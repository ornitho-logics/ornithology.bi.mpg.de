# NOTES
# Builds the globe basemap (CONTENT/main/basemap.webp) and the N_birds / N_species
#   counts in _variables.yml.
# Telemetry sources, in order of priority (tags and data overlap between them):
#   1. KINEIS.doppler   : all points
#   2. ARGOS2.locations : only outside the KINEIS time window of the same tag
#   3. ARGOS.locations  : only outside the KINEIS and ARGOS2 time windows of the same tag
#   Overlap is resolved per tag and time window (not per timestamp) because the same fix
#   carries different timestamps (time zone offsets) across the three databases.
#   + DRUID.GPS (GPS tags).
# Species are taken from tracking_meta.capture_deployments, ARGOS2.project_list and
#   ARGOS.project_list (tag IDs are re-used, so matching is done on the deployment date).
# DEM: NOAA ETOPO (2 arc-min) via marmap; downloaded once and cached in ~/etopo.

#! Packages, settings

require(dbo)
require(data.table)
require(rnaturalearth)
require(sf)
require(terra)
require(marmap)

OUT_WEBP <- "./CONTENT/main/basemap.webp"
OUT_VARS <- "./_variables.yml"
LC_OK <- as.character(0:3) # Argos/Kineis location classes kept
MAX_SPEED <- 100 # km/h
OVERLAP_BUFFER <- 1 # days added to each side of a higher-priority time window


#! Functions

# remove rows of x (id, date) falling inside the per-tag time window of any of the
#   higher-priority datasets in ...
drop_overlap <- function(x, ...) {
  w <- rbindlist(list(...))[,
    .(start = min(date) - OVERLAP_BUFFER * 86400, end = max(date) + OVERLAP_BUFFER * 86400),
    by = id
  ]
  x[, rid := .I]
  hit <- w[x, on = .(id, start <= date, end >= date), nomatch = 0L, unique(rid)]
  o <- x[!rid %in% hit]
  x[, rid := NULL]
  o[, rid := NULL]
  o
}

# tag -> species, using the most recent deployment before each point
#  (points before the first deployment take the first one)
add_species <- function(x, deployments) {
  x[, i := .I]
  o <- deployments[x[, .(id, date, i)], on = .(id, start = date), roll = Inf, rollends = c(TRUE, TRUE)]
  x[o, species := i.species, on = "i"]
  x[, i := NULL]
}

haversine_km <- function(lon1, lat1, lon2, lat2) {
  rad <- pi / 180
  a <- sin((lat2 - lat1) * rad / 2)^2 + cos(lat1 * rad) * cos(lat2 * rad) * sin((lon2 - lon1) * rad / 2)^2
  2 * 6371 * asin(pmin(1, sqrt(a)))
}

# drop points reached at an unrealistic speed from the previous point of the same tag
speed_filter <- function(x, max_speed = MAX_SPEED) {
  setorder(x, id, date)
  x[, speed_kmh := haversine_km(data.table::shift(lon), data.table::shift(lat), lon, lat) /
    pmax(as.numeric(date - data.table::shift(date), units = "hours"), 1 / 60), by = id]
  x[is.na(speed_kmh) | speed_kmh < max_speed][, speed_kmh := NULL]
}


# DATA: base layers
# Natural Earth, cached in ~/naturalearth (downloaded on first use)
ne_get <- function(type) {
  args <- list(scale = 10, type = type, category = "physical", returnclass = "sf", destdir = path.expand('~/naturalearth'))
  tryCatch(do.call(ne_load, args), error = function(e) do.call(ne_download, args))
}
land <- ne_get("land") |> sf::st_geometry()
oceans <- ne_get("ocean") |> sf::st_geometry()
rivers <- ne_get("rivers_lake_centerlines") |>
  dplyr::filter(featurecla == "River" & scalerank < 6) |>
  sf::st_geometry()

# ETOPO, 2 arc-min (same resolution as ETOPO2v2c); keep = TRUE caches the download
dir.create('~/etopo', showWarnings = FALSE)
options(timeout = max(1800, getOption("timeout")))
dem <- getNOAA.bathy(
  lon1 = -180,
  lon2 = 180,
  lat1 = -90,
  lat2 = 90,
  resolution = 2,
  keep = TRUE,
  path = path.expand('~/etopo')
) |>
  marmap::as.raster() |>
  terra::rast()


# DATA: deployments (tag -> species)
dep <- rbind(
  dbq(q = "SELECT tag_id id, species, deploy_date start FROM tracking_meta.capture_deployments
            WHERE tag_id <> 'na'")[, start := as.POSIXct(start)],
  dbq(q = "SELECT CAST(ID AS CHAR) id, species, start_date start FROM ARGOS2.project_list"),
  dbq(q = "SELECT CAST(ID AS CHAR) id, species, start_date start FROM ARGOS.project_list")
)
dep[is.na(start), start := as.POSIXct("1900-01-01")]
dep <- unique(dep, by = c("id", "start"))
setkey(dep, id, start)


# DATA: Argos tracks
# KINEIS (several messages per doppler fix)
kn <- dbq(
  q = "SELECT DISTINCT deviceRef id, dopplerDatetime date, dopplerLocLat lat, dopplerLocLon lon,
              dopplerLocClass lc
        FROM KINEIS.doppler
          WHERE dopplerLocLat IS NOT NULL"
)
add_species(kn, dep)

# ARGOS2
# (all tags, not only those in ARGOS2.project_list)
ag2 <- dbq(
  q = "SELECT CAST(platformId AS CHAR) id, locationDate date, latitude lat, longitude lon,
              locationClass lc
        FROM ARGOS2.locations
          WHERE latitude IS NOT NULL AND locationDate IS NOT NULL"
)
ag2[, `:=`(lat = as.numeric(lat), lon = as.numeric(lon))]
add_species(ag2, dep)

# ARGOS
# (all tags; species from project_list via project_id, else from the deployments lookup)
ag <- dbq(
  q = "SELECT DISTINCT CAST(l.tagID AS CHAR) id, l.locationDate date, l.latitude lat, l.longitude lon,
              l.locationClass lc, p.species
        FROM ARGOS.locations l
          LEFT JOIN ARGOS.project_list p ON p.pk = l.project_id
            WHERE l.latitude IS NOT NULL AND l.locationDate IS NOT NULL AND l.tagID > 0"
)
ag_sp <- ag$species
add_species(ag, dep)
ag[!is.na(ag_sp), species := ag_sp[!is.na(ag_sp)]]
rm(ag_sp)

ag2 <- drop_overlap(ag2, kn[, .(id, date)])
ag <- drop_overlap(ag, kn[, .(id, date)], ag2[, .(id, date)])

ag <- rbindlist(list(KINEIS = kn, ARGOS2 = ag2, ARGOS = ag), use.names = TRUE, idcol = "src")
ag <- ag[lc %in% LC_OK]
ag <- speed_filter(ag)
ag[, .N, src]


# DATA: GPS tracks
# DRUID
dr <- dbq(
  q = "SELECT LOWER(tag_id) id, timestamp date, latitude lat, longitude lon, 'G' lc
        FROM DRUID.GPS
          WHERE latitude IS NOT NULL AND latitude <> 0 AND longitude <> 0"
)
add_species(dr, dep)
dr[, src := "DRUID"]


# ALL POINTS
pp <- rbind(ag, dr, use.names = TRUE)
pp <- pp[between(lat, -90, 90) & between(lon, -180, 180)]

pp[, date := lubridate::round_date(date, "45 minutes")]
pp <- unique(pp, by = c("id", "date")) |>
  sf::st_as_sf(coords = c("lon", "lat"), crs = 4326)


# EXPORT: _variables.yml
vars <- if (file.exists(OUT_VARS)) yaml::read_yaml(OUT_VARS) else list()
# tags without a known species are counted as birds but not as species
vars$N_birds <- length(unique(pp$id))
vars$N_species <- length(unique(na.omit(pp$species)))
yaml::write_yaml(vars, OUT_VARS)
vars


#- COLORS
dem_col <- c("#14342c", "#2f3e46", "#344d50", "#537970") # |> rev()
land_border_col <- "#769991e8"
ocean_col <- "#5b469b29"
river_col <- "#344d50"
ids_col_ramp <- scales::colour_ramp(
  c("#ffe1a8", "#afc99e", "#c78970", "#e6a851")
)

sp <- unique(na.omit(pp$species))
unknown_sp_col <- "#e8e3d3" # tags without a known species
# scales::show_col(ids_col_ramp(seq(0, 1, length = length(sp))))

ids_col <- data.table(
  species = forcats::fct_relevel(sp, "PESA", after = 0) |> levels()
)
ids_col[, species := forcats::fct_relevel(species, "REPH", after = 5)]
ids_col[, col := ids_col_ramp(seq(0, 1, length = length(species)))]
pp$col <- NULL
pp <- merge(pp, ids_col, all.x = TRUE)
pp$col[is.na(pp$col)] <- unknown_sp_col


#+ MAP
# rendered at 2x then downscaled to 4096 x 2048 webp
tmp_png <- tempfile(fileext = ".png")
ragg::agg_png(tmp_png, width = 4096 * 2, height = 2048 * 2)

terra::plot(
  dem,
  mar = c(0, 0, 0, 0),
  maxcell = 5000000,
  legend = FALSE,
  buffer = FALSE,
  axes = FALSE,
  breakby = "cases",
  col = colorRampPalette(dem_col)(20)
)

plot(oceans, add = TRUE, border = NA, lwd = 3, col = ocean_col)

plot(land, add = TRUE, border = land_border_col, lwd = 3, col = NA)

plot(rivers, add = TRUE, col = river_col, border = NA, size = 0.2)

plot(sf::st_geometry(pp), col = pp$col, add = TRUE, pch = 20, cex = 1.5)

dev.off()

# ImageMagick (system)
system2("convert", c(tmp_png, "-resize", "4096x2048", "-quality", "80", OUT_WEBP))
unlink(tmp_png)

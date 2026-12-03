# NOTES
# Builds the globe texture (CONTENT/main/basemap.webp), its bump map (CONTENT/main/bump.webp,
#   used by js/my_globe.gl.js) and the N_birds / N_species counts in _variables.yml.
# Telemetry sources, in order of priority (tags and data overlap between them):
#   1. KINEIS.doppler   : all points
#   2. ARGOS2.locations : only outside the KINEIS time window of the same tag
#   3. ARGOS.locations  : only outside the KINEIS and ARGOS2 time windows of the same tag
#   Overlap is resolved per tag and time window (not per timestamp) because the same fix
#   carries different timestamps (time zone offsets) across the three databases.
#   + DRUID.GPS (GPS tags).
# Species are taken from tracking_meta.capture_deployments, ARGOS2.project_list and
#   ARGOS.project_list (tag IDs are re-used, so matching is done on the deployment date).
# Not bird data, dropped: points recorded before a tag's first known deployment, and all
#   points at the tag manufacturer (Microwave Telemetry, Columbia MD: tests of new and
#   refurbished tags).
# Map: shaded relief (NOAA ETOPO 2022, ice-sheet surface, downloaded once at texture size
#   and cached in ~/etopo) + tracks drawn as faint glowing lines of one colour, so brightness
#   shows how heavily an area is used. The site's orange is left to the clickable study sites.

#! Packages, settings

require(dbo)
require(data.table)
require(rnaturalearth)
require(sf)
require(terra)

W <- 4096 # texture size: equirectangular, 2:1
H <- 2048
OUT_WEBP <- "./CONTENT/main/basemap.webp"
OUT_BUMP <- "./CONTENT/main/bump.webp"
OUT_VARS <- "./_variables.yml"
LC_OK <- as.character(0:3) # Argos/Kineis location classes kept
MAX_SPEED <- 100 # km/h
OVERLAP_BUFFER <- 1 # days added to each side of a higher-priority time window
MTI <- c(lon = -76.85, lat = 39.2) # Microwave Telemetry Inc., Columbia, MD
MTI_RADIUS <- 25 # km
SEG_MAX_DAYS <- 7 # consecutive fixes further apart (in time or space) are not joined
SEG_MAX_KM <- 2500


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

# drop out-and-back spikes (single outlying fixes) from tracks x (bird, date, lon, lat)
drop_spikes <- function(x, km = 300, passes = 2) {
  setorder(x, bird, date)
  for (k in seq_len(passes)) {
    x[, `:=`(
      a = haversine_km(data.table::shift(lon), data.table::shift(lat), lon, lat),
      b = haversine_km(lon, lat, data.table::shift(lon, -1), data.table::shift(lat, -1)),
      c = haversine_km(data.table::shift(lon), data.table::shift(lat), data.table::shift(lon, -1), data.table::shift(lat, -1))
    ), by = bird]
    x <- x[is.na(a) | is.na(b) | !(a > km & b > km & c < 0.3 * pmin(a, b))]
  }
  x[, c("a", "b", "c") := NULL]
}

# consecutive fixes of the same bird -> line segments (lon0, lat0, lon, lat);
#   segments crossing the antimeridian are drawn twice, once on each side of the map
track_segments <- function(x) {
  setorder(x, bird, date)
  x[, `:=`(
    lon0 = data.table::shift(lon), lat0 = data.table::shift(lat),
    hours = as.numeric(difftime(date, data.table::shift(date), units = "hours"))
  ), by = bird]
  s <- x[!is.na(lon0)][, km := haversine_km(lon0, lat0, lon, lat)]
  s <- s[hours <= SEG_MAX_DAYS * 24 & km < SEG_MAX_KM & km / hours <= MAX_SPEED, .(lon0, lat0, lon, lat)]
  s[, dx := lon - lon0]
  w <- s[abs(dx) > 180]
  rbind(
    s[abs(dx) <= 180],
    w[, .(lon0, lat0, lon = lon - 360 * sign(dx), lat, dx)],
    w[, .(lon0 = lon0 + 360 * sign(dx), lat0, lon, lat, dx)]
  )[, dx := NULL]
}


# DATA: base layers
# Natural Earth, cached in ~/naturalearth (downloaded on first use)
ne_get <- function(type) {
  args <- list(scale = 10, type = type, category = "physical", returnclass = "sf", destdir = path.expand('~/naturalearth'))
  tryCatch(do.call(ne_load, args), error = function(e) do.call(ne_download, args))
}
land <- ne_get("land") |> sf::st_geometry()
lakes <- ne_get("lakes") |> sf::st_geometry()

# ETOPO 2022 (60 arc-sec, ice-sheet surface), resampled by NOAA to the texture grid
dir.create('~/etopo', showWarnings = FALSE)
dem_file <- path.expand(sprintf('~/etopo/etopo2022_surface_%dx%d.tif', W, H))
if (!file.exists(dem_file)) {
  options(timeout = max(1800, getOption("timeout")))
  download.file(
    paste0(
      "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage?",
      "bbox=-180,-90,180,90&bboxSR=4326&imageSR=4326&size=", W, ",", H,
      "&format=tiff&pixelType=F32&interpolation=+RSP_BilinearInterpolation&compression=LZ77",
      "&renderingRule=%7B%22rasterFunction%22:%22none%22%7D",
      "&mosaicRule=%7B%22where%22:%22Name=%27ETOPO_2022_v1_60s_surface%27%22%7D&f=image"
    ),
    dem_file,
    mode = "wb"
  )
}
dem <- rast(dem_file)
crs(dem) <- "EPSG:4326"
stopifnot(nrow(dem) == H, ncol(dem) == W, ext(dem) == ext(-180, 180, -90, 90))


# DATA: deployments (tag -> species)
dep <- rbind(
  dbq(q = "SELECT tag_id id, species, deploy_date start FROM tracking_meta.capture_deployments
            WHERE tag_id <> 'na'")[, start := as.POSIXct(start)],
  dbq(q = "SELECT CAST(ID AS CHAR) id, species, start_date start FROM ARGOS2.project_list"),
  dbq(q = "SELECT CAST(ID AS CHAR) id, species, start_date start FROM ARGOS.project_list")
)
first_dep <- dep[!is.na(start), .(first_dep = min(start)), by = id]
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

# not bird data: tests before the first known deployment (1 day of slack for time zones)
#   and at the manufacturer (also catches refurbished tags and tags without deployment data)
pp <- merge(pp, first_dep, by = "id", all.x = TRUE)
pp <- pp[is.na(first_dep) | date >= first_dep - 86400][, first_dep := NULL]
pp <- pp[haversine_km(lon, lat, MTI["lon"], MTI["lat"]) >= MTI_RADIUS]

pp[, date := lubridate::round_date(date, "45 minutes")]
pp <- unique(pp, by = c("id", "date"))


# EXPORT: _variables.yml
vars <- if (file.exists(OUT_VARS)) yaml::read_yaml(OUT_VARS) else list()
# tags without a known species are counted as birds but not as species
vars$N_birds <- length(unique(pp$id))
vars$N_species <- length(unique(na.omit(pp$species)))
yaml::write_yaml(vars, OUT_VARS)
vars


#- COLORS
# from the site palette: page #28303a, sage #9cc0b7, ink #ebeee6 (accent #e66119 = study sites)
ocean_col <- c("#34454f", "#27333d", "#1f2830", "#192027") # shelf -> abyss
land_col <- c("#323e39", "#3a4640", "#45504a", "#59625b", "#747a72") # lowland -> high / ice
coast_col <- adjustcolor("#9cc0b7", 0.45)
lake_border_col <- adjustcolor("#9cc0b7", 0.25)
track_col <- "#f6ecd6"


#+ MAP
# relief: depth tints at sea, elevation tints on land, multiplied by a hillshade
z <- values(dem)[, 1]
is_land <- values(rasterize(vect(land), dem, field = 1, background = 0))[, 1] == 1 &
  values(rasterize(vect(lakes), dem, field = 1, background = 0))[, 1] == 0

# hillshade: NW key light + W fill light, relief exaggerated for the global scale
dem_x <- dem * 12
slope <- terrain(dem_x, "slope", unit = "radians")
aspect <- terrain(dem_x, "aspect", unit = "radians")
hs <- 0.7 * shade(slope, aspect, angle = 40, direction = 315) +
  0.3 * shade(slope, aspect, angle = 40, direction = 255)
hs <- values(hs)[, 1]
hs[is.na(hs)] <- sin(40 * pi / 180) # flat
rm(dem_x, slope, aspect)

rgbv <- matrix(0, nrow = length(z), ncol = 3)
rgbv[is_land, ] <- colorRamp(land_col, space = "Lab")((pmin(pmax(z[is_land], 0), 4500) / 4500)^0.6)
rgbv[!is_land, ] <- colorRamp(ocean_col, space = "Lab")(sqrt(pmin(pmax(-z[!is_land], 0), 7000) / 7000))
rgbv <- pmin(rgbv * ifelse(is_land, 0.5 + 0.75 * hs, 0.9 + 0.16 * hs), 255) / 255 # flat ground ~ x1

relief <- array(0, dim = c(H, W, 3))
for (k in 1:3) relief[, , k] <- matrix(rgbv[, k], nrow = H, ncol = W, byrow = TRUE)
rm(rgbv, hs)

# tracks: a re-used tag ID is a different bird
segs <- pp[, .(bird = paste(id, species), date, lon, lat)] |>
  drop_spikes() |>
  track_segments()

tmp_png <- tempfile(fileext = ".png")
ragg::agg_png(tmp_png, width = W, height = H, background = ocean_col[4])
par(mar = c(0, 0, 0, 0))
plot.new()
plot.window(c(-180, 180), c(-90, 90), xaxs = "i", yaxs = "i")

rasterImage(relief, -180, -90, 180, 90, interpolate = TRUE)

plot(land, add = TRUE, border = coast_col, col = NA, lwd = 1.1)
plot(lakes, add = TRUE, border = lake_border_col, col = NA, lwd = 0.6)

# glow (wide, faint) -> body -> core; overlapping lines add up, so busy flyways shine
with(segs, {
  segments(lon0, lat0, lon, lat, col = adjustcolor(track_col, 0.010), lwd = 7)
  segments(lon0, lat0, lon, lat, col = adjustcolor(track_col, 0.025), lwd = 2.6)
  segments(lon0, lat0, lon, lat, col = adjustcolor(track_col, 0.14), lwd = 0.8)
})

dev.off()

# ImageMagick (system)
system2("convert", c(tmp_png, "-quality", "88", OUT_WEBP))
unlink(tmp_png)


#+ BUMP MAP
# elevation (sqrt, so lowland relief shows too), flat sea; half the texture size is plenty
bump <- sqrt(pmin(pmax(z, 0), 6000) / 6000)
tmp_png <- tempfile(fileext = ".png")
png::writePNG(matrix(bump, nrow = H, ncol = W, byrow = TRUE), tmp_png)
system2("convert", c(tmp_png, "-resize", "50%", "-quality", "90", OUT_BUMP))
unlink(tmp_png)

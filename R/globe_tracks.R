# NOTES
# TODO this script needs refactoring.
# DEM: NOAA ETOPO (2 arc-min) via marmap; downloaded once and cached in ~/etopo.

#! Packages, settings

require(dbo)
require(data.table)
require(rnaturalearth)
require(sf)
require(terra)
require(marmap)


# DATA: base layers
land <- ne_load(
  scale = 10,
  type = "land",
  category = "physical",
  returnclass = "sf",
  destdir = '~/naturalearth'
) |>
  sf::st_geometry()
oceans <- ne_load(
  scale = 10,
  type = "ocean",
  category = "physical",
  returnclass = "sf",
  destdir = '~/naturalearth'
) |>
  sf::st_geometry()
rivers <- ne_load(
  scale = 10,
  type = "rivers_lake_centerlines",
  category = "physical",
  returnclass = "sf",
  destdir = '~/naturalearth'
) |>
  dplyr::filter(featurecla == "River" & scalerank < 6) |>
  sf::st_geometry()

# ETOPO, 2 arc-min (same resolution as ETOPO2v2c); keep = TRUE caches the download
dir.create('~/etopo', showWarnings = FALSE)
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


# DATA: tracks
# ARGOS
ag <- dbq(q = "SELECT * FROM ARGOS.ARGOS_ALL where latitude is not NULL")
ag2 <- dbq(
  q = "SELECT l.platformId tagID, l.locationDate, l.latitude, l.longitude, l.locationClass, p.species  FROM ARGOS2.locations l JOIN ARGOS2.project_list p on l.platformId = p.ID where l.latitude is not NULL"
)
ag <- rbind(ag, ag2)

ag <- tracktools::argos_prepare(ag)
tracktools::speed_along(ag)
ag <- ag[speed_kmh < 100][, speed_kmh := NULL]
setnames(ag, c("id", "lat", "lon", "date", "lc", "species"))
ag <- ag[lc %in% c(0:3)]

# DRUID
dr <- dbq(q = "SELECT distinct species from DRUID.project_list")
dr <- dr[,
  dbq(
    q = paste0(
      "SELECT CONVERT(tagID, char) as id,latitude lat, longitude lon,timestamp date, 'G' lc
                      FROM DRUID.GPS_",
      species,
      " WHERE latitude is not NULL"
    )
  ),
  by = species
]


# ALL POINTS
pp <- rbind(ag, dr)

pp[, date := lubridate::round_date(date, "45 minutes")]
pp <- unique(pp, by = c("id", "date")) |>
  sf::st_as_sf(coords = c("lon", "lat"), crs = 4326)


# EXPORT: add to ~/github/ornithology.bi.mpg.de/_variables.yml
# TODO: write to yml directly?
# N_birds
unique(pp$id) |> length()
# N_species
unique(pp$species) |> length()


#- COLORS
dem_col <- c("#14342c", "#2f3e46", "#344d50", "#537970") # |> rev()
land_border_col <- "#769991e8"
ocean_col <- "#5b469b29"
river_col <- "#344d50"
ids_col_ramp <- scales::colour_ramp(
  c("#ffe1a8", "#afc99e", "#c78970", "#e6a851")
)

sp <- unique(pp$species)
# scales::show_col(ids_col_ramp(seq(0, 1, length = length(sp))))

ids_col <- data.table(
  species = forcats::fct_relevel(sp, "PESA", after = 0) |> levels()
)
ids_col[, species := forcats::fct_relevel(species, "REPH", after = 5)]
ids_col[, col := ids_col_ramp(seq(0, 1, length = length(species)))]
pp$col <- NULL
pp <- merge(pp, ids_col)


#+ MAP

ragg::agg_png("./src/Globe/basemap.png", width = 4096 * 2, height = 2048 * 2)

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

plot(pp, col = pp$col, add = TRUE, pch = 20, cex = 1.5)

dev.off()

fs::file_copy(
  './src/Globe/basemap.png',
  '~/github/ornithology.bi.mpg.de/CONTENT/main',
  overwrite = TRUE
)

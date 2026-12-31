# Central Park demo basemap — attribution and source
Map data © OpenStreetMap contributors, licensed under ODbL 1.0:
https://www.openstreetmap.org/copyright
https://opendatacommons.org/licenses/odbl/1-0/

The small public source extract was fetched Dec 31, 2026 from https://overpass-api.de/api/interpreter (data timestamp is in centralParkBasemap.json). The project distributes the projected, simplified derivative geometry in centralParkBasemap.json under ODbL 1.0. Application code and fictional timings are separate from that data license. The fictional GPS geometry follows the public OSM path graph and is also supplied under ODbL 1.0. It is a static local map of one public demo area, not an offline global map service. Dataset query:
```
[out:json][timeout:25];(way["highway"~"primary|secondary|tertiary|residential|footway|path"](40.759,-73.982,40.795,-73.950);way["leisure"="park"](40.759,-73.982,40.795,-73.950);way["natural"="water"](40.759,-73.982,40.795,-73.950););out geom(40.757,-73.984,40.797,-73.948);
```
No personal activity data is included. The synthetic run is not a recommended or navigable route. No browser request is made to the map source.

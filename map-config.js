// Replace the tile provider here when traffic grows; keep required attribution.
window.MUSUBU_MAP_CONFIG = {
 // Public, domain-restricted Web Dynamic Map Client ID only; never a Client Secret.
 naverClientId: '3qkz6i5ylf',
 regionalJourneyMaps: true,
 // Place photo add/remove (place-photos.js). Also needs the server switch musubu_photos.settings.enabled.
 placePhotoEditing: true,
 tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
 attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
 maxZoom: 19,
 routeTileUrl: 'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=6acea95f9bee41778d0e85fc7818102c',
 routeRetinaTileUrl: 'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}@2x.png?apiKey=6acea95f9bee41778d0e85fc7818102c',
 routeAttribution: 'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | © <a href="https://openmaptiles.org/">OpenMapTiles</a> | © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
 regions: {
  nonsan: {id:'nonsan',name_ko:'논산',name_ja:'論山',latitude:36.190,longitude:127.170,zoom:12,bounds:[[36.04,126.98],[36.36,127.40]]},
  fukuoka: {id:'fukuoka',name_ko:'후쿠오카',name_ja:'福岡',latitude:33.588,longitude:130.380,zoom:14,bounds:[[33.1,130.0],[33.9,131.6]]}
 }
};

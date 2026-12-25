// Dosya türünü uzantıya değil içeriğe bakarak belirler.
import { head } from './text.js';
import { readKml, readKmz } from './kml.js';
import { readGml } from './gml.js';
import { readDxf, isBinaryDxf } from './dxf.js';
import { readGeoJson } from './geojson.js';
import { parsePoints } from './points.js';

export async function readFile(buf, name = '') {
  if (!buf.byteLength) throw new Error('Dosya boş.');
  const h = head(buf), ext = name.toLowerCase().split('.').pop(), t = h.replace(/^[\uFEFFï»¿\s]+/, '').replace(/\0/g, '');
  let r;
  if (/^AC10\d\d/.test(h) || /^AC1\.|^AC2\.|^MC0/.test(h)) r = (await import('./dwg.js')).readDwg(buf);
  else if (isBinaryDxf(buf)) r = (await import('./dwg.js')).readBinaryDxf(buf);
  else if (h.startsWith('PK')) {
    if (ext === 'kmz' || /doc\.kml|\.kml/i.test(h)) r = readKmz(buf);
    else throw new Error('ZIP dosyasını önce Dosyalar uygulamasında açın, sonra içindeki çizimi seçin.');
  } else if (t.startsWith('<')) {
    if (/<(\w+:)?kml\b/i.test(t) || ext === 'kml') r = readKml(buf);
    else if (/opengis\.net\/gml|<gml:|FeatureCollection|CityModel/i.test(t) || ext === 'gml' || ext === 'xml') r = readGml(buf);
    else throw new Error('Bu XML dosyasında harita verisi bulunamadı.');
  } else if (t.startsWith('{')) r = readGeoJson(buf);
  else if (ext === 'dxf' || /^\s*0\s*\r?\n\s*SECTION/i.test(t) || /^\s*999\s*\r?\n/.test(t)) r = readDxf(buf);
  else if (/^(ncz|nca|ncp|dgn|shp|dbf|shx|gpkg|pdf|rvt|zip|rar|7z)$/.test(ext)) throw new Error(ADVICE[ext] || `.${ext} dosyası açılamıyor. DXF, DWG, KML ya da GML olarak kaydedin.`);
  else if (/[\x00-\x08]/.test(h.slice(0, 200)) && !/^ÿþ|^þÿ/.test(h)) throw new Error('Bu dosya türü tanınmadı. DXF, DWG, KML, KMZ, GML, GeoJSON ya da nokta listesi açılabilir.');
  else r = parsePoints(buf);
  if (!r.features.length) throw new Error('Dosyada haritaya alınacak çizim bulunamadı.' + (r.warnings.length ? ' ' + r.warnings.join(' ') : ''));
  return r;
}
const NCZ = 'Netcad proje dosyası (.ncz) kapalı bir biçimdir ve burada açılamaz. Netcad\'de projeyi DXF ya da KML olarak kaydedin.';
const ADVICE = { ncz: NCZ, nca: NCZ, ncp: NCZ, shp: 'Shapefile henüz açılamıyor. Dosyayı KML ya da GeoJSON olarak kaydedin.', pdf: 'PDF açılamaz. Çizimin DXF, DWG ya da KML halini kullanın.', rar: 'Arşivi önce açın, sonra içindeki çizimi seçin.', '7z': 'Arşivi önce açın, sonra içindeki çizimi seçin.' };

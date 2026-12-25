# Pafta

Haritacılar için iPhone'da çalışan web uygulaması. DXF, DWG, KML, KMZ, GML, GeoJSON ve nokta listesi açar ve yazar; ITRF96 3° dilimlerinde nokta, çizgi ve alan üretir.

- `npm install` ve `node build.mjs`: yayımlanacak dosyaları `docs/` klasörüne üretir. `docs/` içeriği herhangi bir statik barındırıcıya (https) yüklenir.
- `node test/io.mjs`: dosya okuma denetimi. `node test/app.mjs`: iPhone boyutunda kullanım denetimi. `xvfb-run -a node test/webkit.mjs`: WebKit denetimi.
- Uydu görüntüsü: Esri World Imagery. Ticari kullanımda Esri'nin kullanım koşullarına bakın; `Görünüm, Kendi altlığım` ile başka XYZ ya da WMS adresi verilebilir.
- Lisanslar `docs/LISANSLAR.txt` içindedir. `@mlightcad/libredwg-web` (GPL) yalnızca denetimde kullanılır, yayımlanan pakete girmez.

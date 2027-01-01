# Gizlilik, veri güvenliği ve kullanım sınırları

**Yayıncı:** Demirhan Özdemir · **Dil:** Türkçe

## İşlenen belgeler nerede kalır?

- Kullanıcı dosyası `input[type=file]` / tarayıcı dosya seçicisi üzerinden **yerel belleğe** alınır.
- PDF metni, görüntü, OCR ve dışa aktarım işlemleri istemcide JavaScript/WebAssembly ile gerçekleştirilir.
- Uygulama dosya yükleyen POST isteği, harici OCR/dönüştürme API'si, analiz/telemetri, kullanıcı kaydı, reklam ve sunucu saklama mekanizması içermez.
- Çıktı `Blob` ve cihazın yerel indirme işlemiyle oluşturulur.
- Tesseract OCR motoru ve dil modeli de dahil olmak üzere JavaScript/WASM çalışma dosyaları GitHub Pages üzerinden indirilir. **Bu indirme, kullanıcının belgesinin GitHub'a yüklendiği anlamına gelmez.**

## Gizlilik güvencesinin gerçek sınırları

- GitHub Pages sunucusu, HTTP isteklerinde IP adresi, tarayıcı bilgisi ve istenen statik dosyaların yolunu görebilir. Sıfır ağ trafiği veya sıfır bağlantı meta verisi iddiası yoktur.
- Kurumsal proxy, güvenlik duvarı, yönetilen tarayıcı/eklenti, DLP veya EDR sistemleri trafiği ve yerel dosya etkinliğini ayrıca kaydedebilir.
- Tarayıcı belleği ve geçici verilerin işletim sistemi tarafından diske yazılmaması garanti edilemez.
- Üçüncü taraf PDF ve OCR bileşenlerinin güvenlik açıklarına karşı tarayıcı güncel tutulmalıdır.
- Bu uygulama bağımsız kurumsal güvenlik sertifikasyonu sağlamaz.
- Web sitelerini kullanmak yönetici yetkisi gerektirmez, ancak kurumunuzun GitHub Pages, JS, WASM, dosya seçimi veya indirmeler üzerindeki engellerini aşamaz. İzin gerekiyorsa BT biriminden onay alın.

## İşlev sınırları

- **OCR:** Türkçe görsel/PDF sayfası tanıma ve alan seçimi; sonuç OCR kalite sınırlarına tabidir.
- **PDF → Word:** Düzenlenebilir dijital metin ya da görsel sayfa modu. Aynı anda bütün grafiklerin birebir korunması ve kusursuz düzenlenebilirlik garanti değildir.
- **PDF → Excel:** Temel hizalı dijital tablolar; en yaygın sütun dizilimindeki satırlar çıkartılır, düzensiz satırlar raporlanarak atlanabilir. Tarama ve karmaşık tablo için uygun değildir.
- **Filigran Kaldırma:** Açık /Watermark türündeki uygun açıklamalar ve sayfanın ilk veya son konumundaki bağımsız, dengeli ve açıkça etiketlenmiş desteklenen metin akışları seçilerek yeni PDF oluşturulur. Sayfa içerik akışları, boyutlar ve kalan açıklama referansları karşılaştırılır. Etiketsiz metinlerde yalnız sınırlı bağımsız akış ve tekrarlama kanıtına sahip adaylar ayrı onayla kaldırılabilir. Görsel ölçütlere uyan diğer desteklenen metinler raporlanır. Gelişmiş bağımsız metin adayları ayrı kullanıcı onayı, PDF.js metin ve çakışma karşılaştırması, seçili sayfalarda sınırlı çözünürlüklü önce/sonra piksel bölgesi kontrolü ile kaldırılabilir. Bu kontroller kusursuz veri koruma garantisi değildir. Açık etiketli bağımsız vektör akışları ve saf vektör Form XObject çağrıları ile açıkça tanımlanmış uygun filigran katmanları ayrı onayla kaldırılabilir. Paylaşılan kaynak nesneleri silinmez ve katman görünürlük ayarı değiştirilmez. Kalan sayfa kaynak sözlükleri ve seçili kaynak nesneleri doğrulanır. Desteklenmeyen karışık sayfa içeriği, etiketsiz vektörler ve taranmış görüntüler kaldırılmaz. Çıktıda kullanılmayan PDF nesneleri kalabilir; bu işlem redaksiyon veya güvenli veri silme değildir. Şifreli ve tespit edilen imzalı belgeler reddedilir.

## Üçüncü taraf

PDF-LIB 1.17.1 (MIT), PDF.js / pdfjs-dist 5.4.624 (Apache-2.0), docx 9.10.0 (MIT), fflate 0.8.3 (MIT). OCR projesinde ayrıca Tesseract.js, Tesseract Core ve Türkçe OCR modelini içeren yerel paket vardır; paketli üçüncü taraf lisansları ayrıca incelenmelidir. Bunların tamamı istemci tarafına gönderilen statik dosyalardır.

**Kritik belge işleme:** Kurumsal bilgi güvenliği politikasının onayını almadan gizli kişisel/kurumsal belge işlemeyin.

Desteklenen, tekrarlanan gri ve saydam çapraz vektörel yazı çizimleri, aynı sayfa akışında bulunduklarında da seçici olarak ayrıştırılabilir. Bu dar kapsamlı yöntem metin ve görsel önizleme kontrolü gerektirir; bütün PDF yapıları desteklenmez.

Açıkça filigran olarak işaretlenmiş, uygun katman kanıtı bulunan Form XObject çağrıları sayfanın başında veya sonunda yer alan birden fazla desteklenen içerik akışından ayrı kullanıcı onayı, metin kontrolü ve önizleme ile ayrılabilir. Kenar damgaları ve açıklama/bağlantı içeren sayfalar bu yeni yöntemle değiştirilmez. Kullanılmayan kaynaklar dosyada kalabilir.

Uygun etiketli birden fazla Form filigranı sayfa bazında grup olarak ayrıştırılabilir. Akış sınırları ve grafik durumu doğrulanır; belirsiz veya desteklenmeyen yapılarda işlem reddedilir.

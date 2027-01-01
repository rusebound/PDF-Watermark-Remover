# Gizlilik ve kullanım sınırları

PDF'ler dosya seçici aracılığıyla yerel olarak alınır. Yapısal analiz Web Worker'da, metin ve görüntü doğrulaması tarayıcıda yapılır. Çıktı yerel Blob indirmesiyle oluşturulur. Uygulamada belge yükleme API'si, analiz/telemetri, reklam, harici CDN veya kullanıcı hesabı yoktur. Sayfa CSP ağ bağlantılarını (connect-src) kapatır. Uygulama, CSS, SVG ve worker dosyaları aynı GitHub Pages adresinden yüklenir.

GitHub Pages ilk açılış ve statik dosya isteklerinde IP ve tarayıcı meta verilerini görebilir. Kurumsal proxy, tarayıcı eklentileri, işletim sistemi veya güvenlik yazılımları ayrıca yerel etkinliği kaydedebilir. Sıfır bağlantı meta verisi, sıfır bellek kalıntısı veya bağımsız güvenlik sertifikasyonu iddiası yoktur.

Web sürümünde 200 MiB dosya boyutu sınırı vardır; sabit sayfa sayısı sınırı yoktur. PDF'nin yapısı ve cihazın belleği performansı etkiler. Desteklenen açıklamalar, bağımsız metin/vektör akışları, tekrarlanan uygun vektörel yazılar ve uygun Form XObject çağrıları otomatik kaldırılabilir. Gelişmiş adaylarda otomatik metin ve ilgili sayfaların sınırlı çözünürlüklü görsel bölge karşılaştırması yapılır. Belirsiz yapılar reddedilir. Taranmış görüntüyle bütünleşmiş filigranlar desteklenmez. Şifreli veya tespit edilen imzalı belgeler düzenlenmez. Kullanılmayan kaynaklar çıktı PDF'sinde kalabilir; bu işlem redaksiyon değildir.

Yalnızca düzenleme yetkiniz olan dosyalarda kullanın. Sonucu kaynak belgeyle kontrol edin. Kurumunuzun bilgi güvenliği ilkelerine uyun.

Motor bileşenleri: PDF-LIB (MIT), PDF.js (Apache-2.0), fflate (MIT). Sürüm bilgileri kaynak paketinde yer alır.

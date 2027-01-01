# PDF Filigran Kaldırma

**[Ücretsiz ve kurulumsuz web aracını açın](https://rusebound.github.io/PDF-Watermark-Remover/)**

Yayıncı: Demirhan Özdemir. PDF dosyalarını tarayıcıda, belge yükleme API'si olmadan inceleyin. Desteklenen metin, açıklama, vektör ve Form XObject filigranlarını otomatik kaldırın. Asıl dosya değiştirilmez; ayrı bir PDF indirilir.

## Kullanım

1. Düzenleme yetkiniz olan PDF'yi seçin.
2. **Filigranları kaldır** düğmesine basın. Motor desteklenen adayları otomatik işler, gelişmiş adayları metin ve görsel olarak doğrular ve başarılı PDF’yi otomatik indirir.
3. Çıktıyı orijinal belgeyle karşılaştırın.

## Özellikler

- Desteklenen ön/arka plan, metin, vektörel yazı ve Form filigranları.
- Bir sayfada birden fazla uygun filigran çağrısı.
- Yerel Web Worker, iptal, ilerleme göstergesi ve toplu görsel doğrulama.
- Web sürümünde en fazla 200 MiB; sabit sayfa sınırı yok, cihaz ve PDF karmaşıklığına göre sonuç değişebilir.
- Harici CDN, hesap, reklam veya belge yükleme servisi yok. Uygulama dosyaları GitHub Pages üzerinden yüklenir.

## Sınırlar

Her filigran kaldırılamaz. Taranmış görüntüyle bütünleşmiş filigranlar ve desteklenmeyen karmaşık PDF yapıları korunur. Şifreli ve tespit edilen imzalı belgeler düzenlenmez. Kullanılmayan nesneler çıktı içinde kalabilir; güvenli veri silme/redaksiyon değildir. Sonucu kontrol edin. [Gizlilik ve kullanım sınırları](docs/GIZLILIK_VE_SINIRLAR.md).

## Kaynak ve diğer sürüm

Web kaynakları `web-src/` klasöründedir. `npm ci` ve `node rebuild.mjs` ile yerel derleme yapılabilir. Önceki [Windows portable önizlemesi](https://github.com/rusebound/PDF-Watermark-Remover/releases/tag/initial-binary) ayrı bir üründür; yeni web motoruyla eşdeğer değildir.

Destek: [GitHub Issues](https://github.com/rusebound/PDF-Watermark-Remover/issues). Gerçek veya hassas belgeleri herkese açık bildirimlerde paylaşmayın.

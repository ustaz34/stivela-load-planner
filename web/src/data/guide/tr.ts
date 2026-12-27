import type { Guide } from '.'

export const TR: Guide = {
  start: {
    title: 'İlk plan',
    parts: [
      'Program ilk açılışta örnek bir sevkiyat gösterir. Menüdeki «Programı gezdir» ekranın bölümlerini sırayla anlatır. Adetlerle ve ölçülerle oynayın; plan her değişiklikten sonra kendiliğinden yenilenir.',
      { steps: [
        'Menüden «Dosyalar», sonra «Yeni boş sevkiyat» deyin.',
        '«Excel’den al» düğmesine basıp listenizi seçin ya da Excel’de kopyaladığınız satırları sayfaya yapıştırın. «Kalem ekle» ile elle de yazabilirsiniz.',
        '«Araç seç» deyip aracınızı seçin.',
        'Planı «Özet» sekmesinde okuyun, «Rapor al» ile yükleme kâğıdını indirin.',
      ] },
      'Bu kılavuz F1 tuşuyla da açılır ve o sırada baktığınız bölümün konusuyla başlar.',
    ],
  },
  goods: {
    title: 'Yük listesi',
    parts: [
      'Program .xlsx ve .csv dosyalarını, Excel’den kopyalanan satırları ve “3 palet 80x120x145, 612 kg” gibi mesajları okur. Sütunları ve ölçü birimini kendisi tanır; yanıldığı sütunu başlığından düzeltirsiniz. Aynı düzende bir liste daha geldiğinde seçiminizi hatırlar.',
      'Adedin yanında bir ağırlık duruyor ve neyin ağırlığı olduğu yazmıyorsa tek parçanın sayılır; bir parça o kadar ağır olamazsa satırın toplamı sayılır ve parçalara bölünür. Pencere hangisini seçtiğini söyler. Bir mesajda hiçbir ürüne yazamadığı ölçü ve ağırlıkları da adıyla gösterir: yüklemeden önce listeyi metinle karşılaştırın.',
      'Listede bir satıra dokununca ayrıntıları açılır:',
      { list: [
        ['«Nasıl çevrilebilir»', '«Dik kalır» koliyi yalnız kendi çevresinde döndürür; üstünde yukarı ok olan koliler böyledir. «Her yöne» yan yatırmaya da izin verir ve çoğu zaman araca daha çok koli sığar.'],
        ['«Üst yük sınırı»', 'Bir kolinin üstüne en çok kaç kilo konabileceği. Bilmiyorsanız «Mukavvadan hesapla» koli ölçüsünden ve mukavva türünden tahmin eder. Boş bırakırsanız koli tavana kadar istiflenebilir sayılır.'],
        ['«Yalnızca tabana konur»', 'Başka malın üstüne konmaması gereken ağır parçalar için.'],
      ] },
    ],
  },
  vehicle: {
    title: 'Araç ve teslimat sırası',
    parts: [
      '«Araç seç» penceresinde TIR, konteyner, kamyon ve panelvanlar hazırdır. Hazır ölçü ve ağırlıklar örnektir; kendi aracınızın iç ölçüsünü, boş ağırlığını ve dingil sınırlarını ruhsatından ve katalogundan yazın.',
      '«Sayı» kutusu boşken program gereken kadar araç kullanır. Bir sayı yazarsanız onu aşmaz ve sığmayan malları söyler.',
      'Yük birkaç yerde inecekse «Durak ekle» deyin ve her kalemde durağı seçin. Duraklar indirme sırasındadır: ilk inecek mal kapıya yakın yerleşir.',
    ],
  },
  rules: {
    title: 'Kurallar',
    parts: [
      { list: [
        ['«Koli payı»', 'Dolunca şişen koliler için her koliye bırakılan ek yer. Küçük bir pay bile araca giren sıra sayısını düşürebilir: birkaç dolu koliyi ölçüp gerçek farkı yazın. Paletlerde de geçerlidir: 13,6 m’lik dorseye 34 euro palet ancak boyda 1 cm payla sığar, her palete 10 mm pay yazınca 33 kalır. Yük boyu neredeyse hiç boşluk bırakmadan dolduruyorsa program planın yanında bunu söyler.'],
        ['«Tabanın desteklenen kısmı»', 'Bir kolinin altının en az ne kadarı dolu olacak. «Tamamı» en sağlam istifi verir, doluluk biraz düşebilir.'],
        ['«Sonraki durağın yükü öncekinin önüne geçmesin»', 'Kapatırsanız araç daha sıkı dolabilir, ama bir durakta mal indirmek için başka durağın malını çıkarmanız gerekebilir.'],
        ['«Dingil sınırlarını aşan plan yapma»', 'Program dingil sınırını aşmak yerine gerekirse daha az mal yükler.'],
      ] },
    ],
  },
  plan: {
    title: 'Planı okumak ve düzeltmek',
    parts: [
      '«Özet» sekmesi araç sayısını, doluluğu ve ağırlığı gösterir; sığmayan mal varsa nedenini yazar. «Boş yere ne sığar» hangi kalemden kaç parça daha girebileceğini söyler. «Ekle» dediğinizde yerleşmiş bloklar kıpırdamaz.',
      'Ortadaki görünümü sürükleyerek çevirin, tekerlekle ya da iki parmakla yakınlaştırın. Alttaki şerit yükleme sırasıdır: üzerinde gezindikçe araç blok blok dolar.',
      '«Uzun ara» bir dakika daha arar. Daha iyi bir plan bulunursa kendiliğinden ekrana gelir.',
      '«Elle düzenle» ile blokları sürükler, döndürür, dışarı alırsınız. «Bitti, kalanını program yerleştirsin» derseniz elle koyduklarınız yerinde kalır, program kalanını çevresine dizer.',
    ],
  },
  balance: {
    title: 'Dingil yükleri',
    parts: [
      'Toplam ağırlık tutsa bile tek bir dingil sınırı aşabilir. «Denge» sekmesi her dingilin yükünü çıkışta ve her duraktan sonra ayrı gösterir, çünkü mal indikçe yük dingiller arasında kayar.',
      'Sınırlar ülke kurallarından ve aracın kendi değerlerinden gelir; hangisi düşükse o geçerlidir.',
      'Bazı araçlarda çeker dingil toplamın %25’ini boşken de taşımaz. O araçta yük, bu payı daha aşağı çekmedikçe uyarı almaz; «Denge» sekmesi bunu yazar.',
      'Araçta bir iki ağır parça varsa öneri parçayla verilir: hangisinin kaç santim kayacağı ya da hangi ikisinin yer değiştireceği.',
      { note: 'Sonuç, yazdığınız ölçü ve ağırlıklar kadar doğrudur. Sınıra yakınsanız aracı kantara çıkarın.' },
    ],
  },
  lashing: {
    title: 'Kaç kayış gerekir',
    parts: [
      '«Bağlama» sekmesi, sert frende, virajda ve kalkışta malın yerinde kalması için kaç kayış gerektiğini EN 12195-1 standardındaki formüllerle hesaplar. Zemini, kayışın gergisini ve gövdenin belgesini siz söylersiniz; yanlış seçilen zemin sonucu çok değiştirir.',
      'Sayı yüksek çıkarsa aynı bölüm, kaydırmaz mat ya da daha güçlü cırcır gibi önlemlerin kaç kayış kazandırdığını gösterir.',
      'Hesap yükleme raporuna da basılır. Kayış tek başına yetmiyorsa rapor bunu ilk sayfada söyler ve ne gerektiğini yazar: arkaya dayama, mat ya da daha dayanıklı bir gövde. Formülleri de basmak için rapor penceresinde «Bağlama hesabı, formülleriyle» kutusunu işaretleyin.',
      'Her kayışa yükün yanında bir çift bağlama noktası gerekir. Kısa ve ağır bir parçada noktalar aracın bütününe yetse de yanında yetmeyebilir; program o zaman sayı vermez, başka yol önerir. Çapraz bağda da bir bağa bir noktanın taşıyabileceğinden fazlası düşmez: gerekirse her köşeye iki bağ önerilir.',
      'Dorsenin dış şasisi delikliyse «Bağlama noktaları» alanında «Delikli yan çerçeve» seçin: delik başına en çok 2.000 daN ve her yanda metrede en çok 3 kayış sayılır. Varsayılan halkalardır (EN 12640), her noktaya bir kayış.',
      { note: 'Hesap, yüklemeden sorumlu kişinin denetiminin yerini tutmaz. Kayışları yola çıktıktan kısa süre sonra ve molalarda yeniden denetleyin.' },
    ],
  },
  carton: {
    title: 'Koli ölçüsünü değiştirmek',
    parts: [
      '«Koli» sekmesi, koliyi birkaç santim büyütüp küçültünce araca kaç koli sığacağını hesaplar. Sınırları «En çok değişim» ve «İç hacim kaybı» ile siz koyarsınız.',
      'Beğendiğiniz ölçünün gerçek yükünüzdeki sonucunu «Yeni ölçüyü planda dene» ile görün. Karar vermeden önce koli üreticinize yeni ölçünün dayanımını ve kalıp bedelini sorun.',
    ],
  },
  pallets: {
    title: 'Kolileri palete dizmek',
    parts: [
      'Yük listesinin altındaki «Kolileri palete diz» dökme kolileri palete yerleştirir. Paleti, en yüksek boyu ve kenardan taşmayı seçin; program kaç palet çıktığını ve her paletin katlarını gösterir.',
      'Kabul ettiğinizde paletler listede kolilerin yerini alır. Her paletin dizilişi raporda, Excel dosyasında ve depo telefonunda bulunur.',
      'Paletleriniz hazır geliyorsa buna gerek yoktur: listeye palet ölçüsünü ve ağırlığını yazın.',
      'Program türü «Palet» olan malı yere ya da paletlerin üstüne koyar. Üst üste duran paletler araç kapısının yüksekliğini geçmez; paletin üstüne elle konan koli tavana kadar çıkabilir.',
    ],
  },
  brake: {
    title: 'Fren testi',
    parts: [
      '«Fren» sekmesi planınızı bir fizik hesabıyla sert frene, viraja ya da kalkışa sokar ve bağlanmamış malın nereye gideceğini gösterir. Şoföre ve depoya kayışın neden gerektiğini anlatmanın kolay yoludur.',
      { note: 'Bu bir canlandırmadır: koliler ezilmez, kayışlar kopmaz. Kaç kayış gerektiğine «Bağlama» sekmesindeki hesap karar verir.' },
    ],
  },
  papers: {
    title: 'Kâğıt, telefon, video, Excel',
    parts: [
      { list: [
        ['«Rapor al»', 'Yükleme sırası, ölçekli çizimler, dingil ve kayış hesabı, kontrol listesi ve imza yerleriyle bir PDF. Firmanızın adını ve logosunu da basar; ikisi videonun başında, ad Excel dosyasında da yer alır.'],
        ['«Depo modu»', 'Yükleme sırasını telefonda blok blok gösterir ve isterseniz okur. Yükleyen kişi eksik kalanı yazar, sonunda ofise gönderilecek bir özet çıkar.'],
        ['«Paylaş»', 'Planı bağlantı, kare kod ya da dosya olarak verir. Bağlantının içinde yük listesi de vardır; onu alan herkes görebilir.'],
        ['«Yükleme videosu»', 'Yükleme sırasını kısa bir video olarak kaydeder. Mesajla gönderilebilir, telefonda açılır.'],
        ['«Excel’e aktar»', 'Yük listesini, araçları ve yükleme sırasını çalışma sayfalarına yazar.'],
      ] },
    ],
  },
  files: {
    title: 'Kayıtlar ve gizlilik',
    parts: [
      'Hesap bu cihazda yapılır; yük listeniz ve planlarınız hiçbir sunucuya gönderilmez. «Dosyalar» altında kaydettiğiniz sevkiyatlar, planlarıyla birlikte bu tarayıcıda durur.',
      { note: 'Tarayıcı verileri silinirse kayıtlar da silinir; Safari bunu, siteyi yedi gün kullanmazsanız kendiliğinden yapar. Önemli sevkiyatları «Dosyaya kaydet» ile bilgisayarınıza alın; başka bir bilgisayarda «Dosyadan aç» ile açılır.' },
    ],
  },
  questions: {
    title: 'Sık sorulanlar',
    parts: [
      { list: [
        ['Araç neden tam dolmadı?', 'Çoğu zaman ağırlık ya da dingil sınırına gelinmiştir, üst yük sınırı veya durak sırası yer bırakmıştır ya da ölçüler araca denk gelmiyordur. «Özet» sekmesinde ağırlığın sınıra ne kadar yaklaştığına bakın.'],
        ['Elle daha çok koli sığdırıyoruz.', 'Listedeki ölçü kolinin dış ölçüsü mü, «Koli payı» sıfır mı bakın. Koli yan yatabiliyorsa «Her yöne» seçin. Depoda koliler ezilerek giriyorsa gerçek ölçüyü yazın.'],
        ['Aynı liste yarın başka bir plan verir mi?', 'Verebilir: sonuç, aramanın ne kadar sürdüğüne bağlıdır. Beğendiğiniz planı kaydedin; kayıtlı sevkiyat aynı planla açılır.'],
        ['3B görünüm açılmıyor.', 'Tarayıcıda donanım hızlandırma kapalı olabilir. O sırada plan düz çizimle gösterilir, hesap aynıdır.'],
      ] },
    ],
  },
  keys: {
    title: 'Klavye',
    parts: [
      { list: [
        ['F1', 'Kılavuzu açar.'],
        ['Ctrl Z, Ctrl Y', 'Geri alır, yineler.'],
        ['Ctrl V', 'Excel’de ya da bir mesajda kopyalanan listeyi alır.'],
        ['Sol ok, sağ ok', 'Yükleme şeridi seçiliyken bir blok geri ya da ileri gider.'],
        ['Alt', 'Elle düzenlerken hizalamayı kapatır.'],
        ['Esc', 'Açık pencereyi kapatır.'],
      ] },
    ],
  },
}

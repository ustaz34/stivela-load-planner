<p align="center"><a href="https://ustaz34.github.io/stivela-load-planner/"><img src="docs/resimler/kapak-tr.jpg" alt="Stivela: TIR ve konteyner için yük planı. Tarayıcıda çalışır, listeniz cihazınızdan çıkmaz." width="100%"></a></p>

<p align="center">
<a href="https://github.com/ustaz34/stivela-load-planner/actions/workflows/ci.yml"><img src="https://github.com/ustaz34/stivela-load-planner/actions/workflows/ci.yml/badge.svg" alt="Sınamalar"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/lisans-PolyForm%20Strict%201.0.0-1f3fc8" alt="Lisans: PolyForm Strict 1.0.0"></a>
<img src="https://img.shields.io/badge/motor-Rust%20%2B%20WebAssembly-1f3fc8" alt="Motor: Rust ve WebAssembly">
<img src="https://img.shields.io/badge/dil-T%C3%BCrk%C3%A7e%20%C2%B7%20English%20%C2%B7%20Deutsch-1f3fc8" alt="Türkçe, İngilizce, Almanca">
</p>

<p align="center"><b><a href="https://ustaz34.github.io/stivela-load-planner/program/">Programı aç</a></b> &nbsp;·&nbsp; <a href="https://ustaz34.github.io/stivela-load-planner/#film">Filmi izle</a> &nbsp;·&nbsp; <a href="https://ustaz34.github.io/stivela-load-planner/">Site ve hesaplar</a> &nbsp;·&nbsp; <a href="README.en.md">English</a></p>

TIR, konteyner, kamyon ve panelvan için yükleme planı ve yük güvenliği programı. Yük listenizi Excel'den, CSV'den ya da bir mesajdan okur. Kaç araç gerektiğini, her kolinin yerini, dingil yüklerini, kaç kayış gerektiğini ve yükleme sırasını hesaplar; hepsini üç boyutlu gösterir ve kâğıda, telefona ya da kısa bir videoya döker.

Tarayıcıda çalışır. Sunucu ve üyelik istemez, internet kesilince de açılır, yüklerinizi hiçbir yere göndermez.

<p align="center"><a href="https://ustaz34.github.io/stivela-load-planner/#film"><img src="docs/resimler/yukleme-tr.webp" alt="Boş bir TIR'a 1.060 koli blok blok yükleniyor; soldaki listede yüklenen adetler sayılıyor, doluluk %91,8 oluyor" width="100%"></a></p>

<p align="center"><a href="https://ustaz34.github.io/stivela-load-planner/#film">Filmin tamamı: 58 saniye, sesli</a></p>

> [!NOTE]
> **Kaynağı görülebilir, kullanımı sınırlı.** Kodu herkes okuyabilir; kişisel ve ticari olmayan amaçla çalıştırabilir. Bir firmanın işinde kullanmak, kodu değiştirmek ve dağıtmak izin ister. Ayrıntı [aşağıda](#lisans).

## Dört resimde

<table>
<tr>
<td width="50%"><img src="docs/resimler/dingil-tr.jpg" alt="Yüklü TIR yandan; altında ön dingil, çeker dingil ve dorse dingillerinin yükü ve sınırı"><br><b>Dingil yükleri</b><br>Kantara çıkmadan, Türkiye ve AB sınırlarına göre, her durakta ayrı ayrı.</td>
<td width="50%"><img src="docs/resimler/fren-tr.jpg" alt="Aynı yük iki kez ani frende: kayışsız ön duvara çarpıyor, sekiz kayışla yerinde kalıyor"><br><b>Bağlama ve fren</b><br>EN 12195-1 formülleriyle kayış sayısı. Fren denemesi farkı gösterir.</td>
</tr>
<tr>
<td><img src="docs/resimler/depo-tr.jpg" alt="Depocunun telefonunda sıradaki blok, yanında basılı yükleme raporu"><br><b>Depo telefonu ve rapor</b><br>Yükleme sırası blok blok, 14 dilde; ölçekli çizimli PDF rapor.</td>
<td><img src="docs/resimler/program.png" alt="Programın ekranı: solda yük listesi, ortada yüklenmiş TIR, sağda planın özeti"><br><b>Program</b><br>Solda yükleriniz, ortada araç, sağda planın özeti ve hesaplar.</td>
</tr>
</table>

## Neler yapar

| Bölüm | Ne verir |
| --- | --- |
| Planlama | Birden çok araç, teslimat sırası, istif sınırı, "yan yatmaz" ve "üstüne konmaz" kuralları, dingil ve faydalı yük sınırları birlikte gözetilir. Kapıdan geçmeyen ya da sığmayan malı nedeniyle söyler |
| Elle düzeltme | Blokları sürükleyip döndürür, kilitler, kalanını yeniden planlatırsınız. Yanlış konan blok hemen işaretlenir |
| Boş yere ne sığar | Boş kalan yere hangi maldan kaç koli daha gireceğini söyler |
| Palet | Dökme kolileri palete dizer, paleti yük olarak plana koyar |
| Dingil | Kantara çıkmadan dingil yükleri, Türkiye ve AB sınırlarına göre; her durakta ayrı ayrı |
| Bağlama | EN 12195-1 ve CTU Kodu formülleriyle gereken kayış sayısı, yerleri ve hesabın satır satır dökümü |
| Koli | Koli ölçüsünü birkaç santim değiştirince araca kaç koli daha gireceğinin haritası ve mukavva dayanımı |
| Fren | Yükü fizik motoruyla ani frene sokar: kayışsız, kayışla ve hesabın önerdiği önlemle |
| Depo telefonu | Yükleme sırası blok blok, 14 dilde; eksik geleni yüklerken yazdırır |
| Çıktı | Ölçekli çizimli PDF rapor, yükleme videosu (MP4), Excel, bağlantı ve kare kod |
| Sunucu | İsteğe bağlı. Başka yazılımların plan istemesi için HTTP arayüzü, tek dosya |

Arayüz Türkçe, İngilizce ve Almancadır. Programın çevresinde sekiz hesap sayfası da vardır (konteynere kaç koli ya da palet sığar, CBM, LDM, dingil yükü, spanzet) ve araç ölçülerinin tabloları.

## Denemek

[Programı açın](https://ustaz34.github.io/stivela-load-planner/program/): kurulum yok, içinde örnek bir sevkiyat hazır bekler. Kılavuz F1 ile açılır.

### Kendi bilgisayarınızda

[Rust](https://rustup.rs) ve [Node.js](https://nodejs.org) (22.12 ya da yenisi) gerekir. Linux, Mac ya da Windows'ta WSL:

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --locked --version 0.2.130
cd web
npm ci
./build-engine.sh
npm run site
cd ..
node deploy/open.mjs
```

Tarayıcınızda site açılır; program aynı adreste `/program/` altındadır. Sunucu ve komut satırı: [docs/kurulum](docs/kurulum/README.md).

## Ne kadar iyi yerleştiriyor

Yerleştirme yazılımları otuz yıldır aynı 1.500 deneme yüküyle ölçülür (BR1-BR15: bir konteyner, 3 ile 100 arası koli çeşidi). Motor bu yüklerin hepsini, her kolinin altı tamamen dolu olacak biçimde, yük başına tek işlemci çekirdeğinde 10 saniyede yerleştirdi. Sayılar konteyner hacminin yüzde kaçının dolduğudur:

| | Stivela, 10 sn | Bulabildiğimiz en iyi yayımlanmış sonuç |
| --- | --- | --- |
| BR1-BR7, az çeşit | 95,67 | 95,52 |
| BR8-BR15, çok çeşit | 92,76 | 92,54 |
| **Hepsi** | **94,12** | **93,93** |

Karşılaştırırken bilin: sağdaki sütun her grubun ayrı ayrı en iyisidir; değerlerin biri dışında hepsi yük başına bir saat çalışan bir yöntemden ve başka bilgisayarlardan gelir. Motorun ayarları her grubun ilk 20 yüküne bakılarak seçildi. Taranan yayınlar [research/akademik.md](research/akademik.md) içindedir; daha yeni bir sonuç gözden kaçmış olabilir.

<details>
<summary><b>İkinci koşul, denetim ve ölçümü yeniden almak</b></summary>

Kolilerin tabanının boşta kalabildiği ikinci koşulda, aynı sürede:

| Destek şartı yok | Süre | Hepsinin ortalaması |
| --- | --- | --- |
| Stivela | 10 sn | 96,51 |
| Araya 2026, hakem onayı almamış ön baskı | 30 sn | 96,31 |
| Aynı yöntem, 300 yükte | 500 sn | 96,62 |
| BSG-VCS, hakemli yayındaki en iyi | 3600 sn | 96,37 |

Bu koşulda bulabildiğimiz en yüksek sayı bizim değil; çok daha uzun süre çalışan yöntemindir. Gerçek yüklemede koli boşta duramayacağından programın kendisi bu koşulu kullanmaz.

Her iki koşulda 1.500 yüklemenin her biri, motordan tek satır kod kullanmayan bir Python betiğiyle ayrıca denetlendi: çakışan, taşan, eksik destekli ya da fazla sayılan koli yok. Yük yük sonuçlar [bench/results](bench/results) klasöründedir. Yeniden almak için (dört çekirdekte bir saat kadar; denetim betiği Python 3 ve numpy ister):

```bash
cargo build --release -p loadplan-cli
# --support yazılmazsa ikinci koşul
./target/release/loadplan bench --set all --time 10 --threads 4 --support --out sonuc.json
python3 bench/check.py sonuc.json
```

</details>

## Bilmeniz gereken sınırlar

- **Hesap yardımıdır.** Yükleme ve bağlamadan sorumlu kişinin kararının yerini tutmaz.
- **Gerçek bir firmada henüz kullanılmadı.** Buradaki bütün sınamalar bilgisayarda yapıldı.
- **Listeyi her zaman doğru okumaz.** Önceden görmediği uydurma metinlerde yaklaşık dört mesajdan biri ve beş Excel listesinden biri elle düzeltme istedi. Program tahmin ettiğini yazar; ekrandakini asıl listeyle karşılaştırın.
- **Standardın kendisi satın alınmadı.** EN 12195-1:2010 ve EN 12642:2016 metinleri ücretlidir. Formüller resmî rehberlerden geldi, bu belgelerde yayımlanan örneklerle sınandı ([kaynaklar](research/kaynaklar.md)).
- **Araç ölçüleri üretici belgelerinden alındı, sizin aracınızdan değil.** Boş aracın dingil payları tahmindir. Dingil sonucuna güvenmek için kendi aracınızın tartısını girin.
- **Mukavva dayanımı tahmindir.** Koli üreticinizin deney değeri varsa onu girin.
- **Fren testi bir canlandırmadır.** Geçerli olan bağlama hesabıdır.
- **Gerçek telefonda ve gerçek Safari'de denenmedi.** Sınamalar Chromium'da koşar; Safari'nin motoru (Linux'ta WebKitGTK) ve Firefox bir kez elle denendi. En eski Safari 16.4'tür.
- **İngilizce ve Almanca metinleri anadili o olan bir lojistikçi okumadı.** Depo telefonundaki öbür diller için de aynısı geçerli.

## Lisans

[PolyForm Strict 1.0.0](LICENSE). Bu bir açık kaynak lisansı değildir: kaynak görünür, haklar saklıdır.

| | |
| --- | --- |
| Kodu okumak | Serbest |
| Ticari olmayan amaçla çalıştırmak: kişisel kullanım, öğrenim, araştırma, okullar, kamu ve hayır kurumları | Serbest |
| Bir firmanın işinde kullanmak | İzin ister |
| Değiştirmek ya da başka bir işin içinde kullanmak | İzin ister |
| Kopyasını dağıtmak ya da satmak | İzin ister |

Tablo özettir, geçerli olan lisans metnidir. İzin istemek ve hata bildirmek için bu depoda bir [konu açın](../../issues). Lisans değişikliğe izin vermediği için kod katkısı alınmıyor.

Başkalarına ait parçalar kendi lisanslarında kalır: [THIRD-PARTY.md](THIRD-PARTY.md).

## Kodu okuyanlar için

| Klasör | İçinde |
| --- | --- |
| `crates/loadplan-core` | Motor: yerleştirme, denetim, dingil, bağlama, koli ve palet hesapları (Rust, `serde` dışında bağımlılığı yok) |
| `crates/loadplan-wasm` | Motorun tarayıcı için derlenen hâli |
| `crates/loadplan-server` | Sunucu ve HTTP arayüzü |
| `crates/loadplan-cli` | Komut satırı aracı ve ölçüm |
| `web` | Program ve hesap sayfaları (TypeScript, Preact, three.js) |
| `deploy` | nginx, Apache, Cloudflare, Docker ve systemd ayarları |
| `bench` | Ölçüm problemleri ve sonuçlar |
| `research` | Araç ölçüleri, ağırlık kuralları ve kaynakların listesi |
| `tools` | Tanıtım filmini çeken araç ([tools/film](tools/film/film.mjs)), Safari ve Firefox motorunda deneme, başkalarına ait parçaların listesi |
| `docs` | Kurulum ve geliştirme notları: [motor](docs/gelistirme/MOTOR.md), [web programı](docs/gelistirme/WEB.md), [liste okuma](docs/gelistirme/LISTE.md) |

<details>
<summary><b>Sınamalar</b></summary>

```bash
cargo test --workspace                 # motor, sunucu ve komut satırı
cd web
npm run types && npm test              # web programı
npx playwright install --with-deps --only-shell chromium
npm run site && npm run e2e -- --project=desktop --project=phone
```

Aynı sınamalar her gönderişte GitHub'da çalışır. Motorun bulduğu her plan ayrıca, yerleştirmeyi yapan koddan bağımsız yazılmış bir denetleyiciden geçer; bir sorun bulursa program onu planın yanında yazar.

</details>

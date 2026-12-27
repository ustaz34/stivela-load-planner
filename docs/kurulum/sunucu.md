# Sunucuyu kurmak

> Lisans yalnız ticari olmayan kullanıma izin verir; bir firmanın işinde kurmak izin ister ([lisans](../../README.md#lisans)).

Sunucu (`loadplan-server`) tek bir dosyadır. İçinde web programı da vardır: adresini tarayıcıda açan programı görür, başka bir yazılım aynı adrese yük listesini gönderip planı geri alır. Veritabanı kullanmaz, diske hiçbir şey yazmaz.

Yalnız tarayıcıda kullanacaksanız gerekmez; onun yolu [README.md](README.md).

## Anahtar

Plan isteyen her yazılıma ayrı bir anahtar verilir. Anahtarı sunucunun kendisi üretir (`loadplan-server key`); aşağıdaki adımlarda yeri gelince yazacaksınız.

Anahtarlar `ad:anahtar` biçiminde, aralarında virgülle yazılır: `depo:3f9a…,siparis:b71c…`. Ad, kayıtlarda kimin istek gönderdiğini gösterir. Bir anahtarı iptal etmek için listeden silip sunucuyu yeniden başlatın. Hiç anahtar yoksa web programı yine açılır, ama plan istekleri reddedilir.

Anahtarı yalnız sunucular arasında kullanın; bir web sayfasının içine yazarsanız sayfayı açan herkes görür.

## Yol 1: Linux'ta hizmet olarak

Sunucuyu derleyin ([README.md](README.md), “Derlemek”). Çıkan dosyayı ve `deploy/server` klasöründeki iki dosyayı sunucuya kopyalayıp, yönetici olarak:

```
install -m 755 loadplan-server /usr/local/bin/
install -m 644 loadplan-server.service /etc/systemd/system/
install -m 600 loadplan-server.env /etc/
loadplan-server key
nano /etc/loadplan-server.env
systemctl daemon-reload
systemctl enable --now loadplan-server
loadplan-server health
```

`nano` satırında `LOADPLAN_API_KEYS=` karşısına `depo:` yazıp az önce üretilen anahtarı ekleyin. Son komut `ok` yazmalı. Hizmet bilgisayar yeniden başlayınca kendiliğinden açılır ve kısıtlı bir hesapla çalışır.

Dışarıdan ulaşım için önüne nginx koyun; şifreli bağlantıyı o sağlar:

```
apt install nginx certbot python3-certbot-nginx
cp loadplan-server.conf /etc/nginx/conf.d/
nano /etc/nginx/conf.d/loadplan-server.conf
nginx -t && systemctl reload nginx
certbot --nginx -d plan.ALANADINIZ
```

`loadplan-server.conf` dosyası `deploy/nginx` klasöründedir; `server_name` karşısına kendi adresinizi yazın.

Yeni sürüm için dosyayı değiştirip yeniden başlatın. Süren planlar yarım bırakılmaz, o ana kadarki en iyi sonuçla yanıtlanır:

```
install -m 755 loadplan-server /usr/local/bin/
systemctl restart loadplan-server
```

## Yol 2: Docker ile

Program klasöründe:

```
docker build -f deploy/docker/Dockerfile -t loadplan .
docker run --rm loadplan key
docker run -d --name loadplan --restart unless-stopped -p 127.0.0.1:8080:8080 -e LOADPLAN_API_KEYS=depo:ANAHTAR loadplan
docker exec loadplan /loadplan-server health
```

İlk derleme uzun sürer, sonrakiler kısalır. Çıkan pakette sunucudan başka bir şey yoktur: yaklaşık 16 MB'lık tek dosya. Daha sıkı kapatmak isteyen, `docker run` satırına `--read-only --cap-drop ALL --security-opt no-new-privileges` ekler; program bunlarla da çalışır. Önüne yine nginx gerekir (yukarıdaki dosya).

## Ayarlar

Hepsi isteğe bağlıdır; `/etc/loadplan-server.env` dosyasına ya da `docker run` komutuna `-e` ile yazılır. `loadplan-server help` aynı listeyi gösterir.

| Ayar | Anlamı | Yazılmazsa |
| --- | --- | --- |
| `LOADPLAN_LISTEN` | Dinlenen adres ve kapı | `127.0.0.1:8080`, yalnız aynı makine |
| `LOADPLAN_API_KEYS` | Anahtarlar, `ad:anahtar,ad:anahtar` | Yok, plan istekleri kapalı |
| `LOADPLAN_PARALLEL` | Aynı anda hesaplanan plan | İşlemciye göre |
| `LOADPLAN_THREADS` | Bir planın kullandığı işlemci çekirdeği | İşlemciye göre, en çok 4 |
| `LOADPLAN_QUEUE` | Sırada bekleyebilen plan | Yer başına 4 |
| `LOADPLAN_MAX_SECONDS` | Bir planın en uzun arama süresi | 60 saniye |
| `LOADPLAN_MAX_KB` | En büyük istek | 4096 kB |
| `LOADPLAN_MAX_ITEMS` | Bir yükteki kalem | 2000 |
| `LOADPLAN_MAX_PIECES` | Bir yükteki parça | 100000 |
| `LOADPLAN_MAX_VEHICLES` | Bir yükün gerektirebileceği araç | 100 |
| `LOADPLAN_WEB` | Başka bir web klasörü. Açılışta okunur; içi değişince sunucuyu yeniden başlatın | İçindeki program |

Yanlış bir değer yazılırsa sunucu başlamaz ve hangi ayarın yanlış olduğunu söyler. Adı yanlış yazılan ayarı kullanmaz, kayıtlara `unknownSettings` diye yazar. `LOADPLAN_MAX_SECONDS` değerini 60'ın üstüne çıkarırsanız nginx dosyasındaki `proxy_read_timeout` süresini de aynı kadar uzatın. `LOADPLAN_MAX_KB` değiştirilirse aynı dosyadaki `client_max_body_size` de aynı sayı yapılır (`8192` için `8192k`).

## Başka yazılıma bağlamak

Bütün adresler, alanlar ve örnekler sunucunun kendi verdiği belgede yazar: `https://plan.ALANADINIZ/openapi.json`. Postman, Insomnia ve kod üreteçleri bu dosyayı doğrudan açar. Postman'da `baseUrl` değişkenine sunucunun adresini, `bearerToken` değişkenine anahtarı yazın.

Uzunluklar tam sayı milimetre, ağırlıklar kilogramdır. En küçük istek:

```
curl https://plan.ALANADINIZ/v1/plan \
  -H "Authorization: Bearer ANAHTAR" \
  -H "Content-Type: application/json" \
  -d '{
    "seconds": 3,
    "load": {
      "items": [
        { "name": "Koli A", "size": [600, 400, 350], "weight": 15, "qty": 200 },
        { "name": "Palet", "size": [1200, 800, 1500], "weight": 420, "qty": 6, "floorOnly": true, "topLoad": 0 }
      ],
      "fleet": [
        { "vehicle": { "id": "tir", "name": "Tenteli 13,6 m", "kind": "semi", "inner": [13610, 2480, 2700], "payload": 24000, "tare": 7000 } }
      ]
    }
  }'
```

Yanıtta `plan.vehicles` araçları, her aracın `groups` listesi yükleme sırasıyla blokları verir: hangi kalem (`item`), hangi köşeden başlayarak (`pos`), hangi yönde duran parçayla (`unit`) ve kaç tane (`n`: sırasıyla boyuna, enine ve üst üste). `plan.left` araçlara sığmayanları sayar.

Bu örnekteki araçta dingil bilgisi yoktur, bu yüzden dingil yükleri hesaplanmaz. Hesaplanması ve sınırların aşılmaması için aracın `axles` alanını doldurun; belgedeki plan örneğinde bir tane vardır.

| Adres | İşi |
| --- | --- |
| `POST /v1/plan` | Yükü araçlara yerleştirir. `loaded` ile verilen, önceden yüklenmiş bloklar yerinde kalır |
| `POST /v1/check` | Bir planı parça parça denetler: taşan, üst üste binen, ezilen, kapıdan geçmeyen, sınırı aşan, eksik ya da fazla sayılan ne varsa söyler |
| `POST /v1/figures` | Elle değiştirilmiş bir aracın ağırlığını, doluluğunu ve dingil yüklerini hesaplar, yanlışlarını söyler |
| `POST /v1/arrange` | Elle dizilmiş blokları yüklenebilecek sıraya koyar |
| `POST /v1/fill-up` | Yüklü araca daha neyin sığdığını bulur; araçtakiler yerinden oynamaz |
| `POST /v1/secure` | Yüklü bir aracın bağlama hesabı: duvarlar ne taşır, kaç gergi kayışı gerekir, nereye; her duraktan sonra yeniden |
| `POST /v1/capacity` | Tek çeşit koliden araca kaç tane sığdığını bulur |
| `POST /v1/best-changes` | Kolinin boyunu, enini ya da yüksekliğini kaç milimetre değiştirince araca en çok koli sığdığını bulur |
| `POST /v1/carton-map` | Kolinin her yeni boyu ve eni için araç başına koli sayısını verir |
| `GET /health` | Sunucunun durumu ve sınırları; anahtar istemez |
| `GET /openapi.json` | Belgenin kendisi; anahtar istemez |

`/v1/fill-up`, `/v1/best-changes` ve `/v1/carton-map` işlemciyi plan kadar yorar; onlar da plan gibi boş yer bekler.

Koli danışmanı kolinin ağırlığını ve üstünde taşıdığı yükü (`topLoad`) değişmemiş sayar. Ürünün yeni ölçüye sığdığını ve mukavvanın yetip yetmediğini koliyi üreten söylemelidir.

Web programının kaydettiği dosyadaki `doc` bölümü `load` ile aynı biçimdedir. İki alanı yalnız web programı anlar: seçilen yasal sınırlar (`legal`) ve elle yerleştirilen bloklar (`loaded`).

Bağlama hesabı için planın bir aracını yükle birlikte geri gönderin:

```
curl https://plan.ALANADINIZ/v1/secure \
  -H "Authorization: Bearer ANAHTAR" \
  -H "Content-Type: application/json" \
  -d '{ "load": …, "vehicle": …, "options": { "walls": "tiltL", "stf": 500, "lc": 2500 } }'
```

`load` plan isteğindekinin aynısı, `vehicle` yanıttaki `plan.vehicles` listesinden bir araçtır. `options` dorsenin duvarlarını ve kayışın etiketindeki değerleri söyler; bütün seçenekler belgede yazar. Yanıtta `most` araçta bulunması gereken kayış sayısı, `states[].straps` kayışların yeridir. Duvarların ve kayışların gerçekten yazıldığı gibi olduğuna yüklemeden önce bakmak sorumlu kişinin işidir.

Bir şey yanlışsa yanıt `error.code`, `error.message` ve yanlış alanın yerini gösteren `error.path` taşır, örneğin `load.items[0].size[1]`.

| Kod | Yanıt | Ne yapmalı |
| --- | --- | --- |
| `key` | 401 | Anahtar eksik ya da yanlış |
| `closed` | 403 | Sunucuya hiç anahtar yazılmamış |
| `json` | 400 | Gönderilen metin geçerli JSON değil |
| `input` | 422 | `path` ile gösterilen değeri düzeltin |
| `limit` | 422 | İstek sunucunun sınırlarını aşıyor; yükü bölün ya da ayarı büyütün |
| `unfinished` | 422 | En uzun sürede bile tam bir yanıt çıkmadı; ne yapılacağını `error.message` söyler |
| `busy` | 503 | Bütün yerler dolu; birkaç saniye sonra yeniden deneyin |

Öteki kodlar belgede yazar.

`seconds` arama süresidir. Uzadıkça plan iyileşebilir, sunucunun sınırından uzun olamaz. Yanıt daha geç gelebilir: istek boş yer için 20 saniyeye kadar bekler, çok kalemli büyük yüklerde de ilk plan geç çıkar (iki işlemciyle 500 çeşit malda yaklaşık 3, 2.000 çeşitte 26 saniye). Yazılımdaki zaman aşımını sunucunun en uzun süresinden 30 saniye fazla tutun.

Sonuçlar hesap yardımıdır. Yükleme ve bağlamadan sorumlu kişinin kararının yerini tutmaz; planı kullanan yazılım bunu kullanıcısına göstermelidir.

## Kayıtlar

```
journalctl -u loadplan-server -f
```

Her istek için bir satır yazılır: saat, istek numarası, adres, sonuç, süre ve anahtarın adı. Gönderilen yük, ad ve adresler hiçbir zaman yazılmaz. Sorun bildiren kişiden yanıttaki `x-request-id` numarasını isteyin; ilgili satır onunla bulunur.

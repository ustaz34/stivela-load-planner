# Kurulum

> Lisans yalnız ticari olmayan kullanıma izin verir; bir firmanın işinde kurmak izin ister ([lisans](../../README.md#lisans)).

Program iki parçadır.

**Web programı** tarayıcıda çalışır. Hesabı kullanıcının kendi bilgisayarı yapar, yükler ve planlar o bilgisayardan çıkmaz. Sunmak, bir klasörü bir web sunucusuna koymaktan ibarettir.

**Sunucu** (`loadplan-server`) isteğe bağlıdır. Başka bir yazılım plan isteyecekse gerekir: yük listesini gönderir, planı geri alır. İçinde web programı da vardır. Kurulumu: [sunucu.md](sunucu.md).

Yazılımcı için bir de [komut satırı aracı](komut-satiri.md) vardır.

## Derlemek

Linux, Mac ya da Windows'ta WSL gerekir. [Rust](https://rustup.rs) ve [Node.js](https://nodejs.org) (22.12 ya da yenisi) kurulu olmalı.

```
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --locked --version 0.2.130
cd web
npm ci
./build-engine.sh
npm run site
cd ..
```

Site `web/dist-site`, yalnız program `web/dist` klasöründe olur; `npm run site` sıkışık kopyaları ve sunucu ayarlarını da koyar. Kendi bilgisayarınızda açmak için `node deploy/open.mjs`.

Sunucuyu da istiyorsanız:

```
LOADPLAN_WEB_DIST=web/dist cargo build --locked --profile server -p loadplan-server
```

Dosya `target/server/loadplan-server` olarak çıkar.

## Bir web sunucusunda sunmak

`web/dist-site` klasörünün içindekileri, gizli dosyalarla birlikte sunucuya koyun. Adres `https://` ile başlamalı; kopyalama ve paylaşma gibi tarayıcı özellikleri şifresiz sayfada çalışmaz.

- **Apache:** ayarlar klasördeki `.htaccess` dosyasındadır.
- **nginx:** `deploy/nginx/loadplan.conf`.
- **Cloudflare:** `deploy/cloudflare` klasöründe `npx wrangler deploy`.

Arama motorları ve sohbetlerdeki önizleme sitenin adresini bilmek ister; derlerken verin: `VITE_SITE=https://adres npm run site`. Site bir klasörün altında duracaksa adresi klasörüyle yazın.

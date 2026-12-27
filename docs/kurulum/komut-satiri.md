# Komut satırı aracı

Bir yazılımcının motoru program olmadan denemesi, bir plana dışarıdan bakması ya da ölçüm yapması içindir. Başka yazılımdan plan istemek için [sunucu](sunucu.md) vardır.

## Derlemek

[Rust](https://rustup.rs) kurulu olmalı. Program klasöründe:

```
cargo build --release -p loadplan-cli
```

Araç `target/release/loadplan` olarak çıkar. Yanlış yazılan bir komut ya da `plan`, `check`, `pallets`, `advise` komutlarında bilinmeyen bir seçenek kullanımı gösterir.

## Yük dosyası

Bütün komutlar yükü JSON dosyasından okur. Biçimi sunucununkiyle aynıdır: `crates/loadplan-server/openapi.json` içindeki örneğin `load` bölümünü bir dosyaya koyup deneyebilirsiniz. Uzunluklar milimetre, ağırlıklar kilogramdır.

## Komutlar

| Komut | Ne yapar |
| --- | --- |
| `loadplan plan yuk.json --time 5 --out plan.json` | Yükü planlar, araçların özetini yazar, planı dosyaya koyar |
| `loadplan check yuk.json plan.json` | Planı, onu yapan koddan bağımsız olarak denetler. Çıkış kodu 0: sorun yok, 1: hata var, 2: okunamadı. `plan.json` sunucunun `/v1/plan` cevabının tamamı da olabilir |
| `loadplan pallets yuk.json --pallet "EPAL 1" --height 1800 --out yeni.json` | Dökme kolileri palete dizer; paletlerden oluşan yeni yükü dosyaya koyar |
| `loadplan advise yuk.json --item 0 --range 60` | Bir kolinin araca kaç tane sığdığını ve ölçüsü biraz değişirse kaç tane sığacağını yazar |
| `loadplan fuzz --seconds 60 --seed 1` | Motoru rastgele yüklerle sınar; hata bulursa en küçük örneğini yazar |
| `loadplan bench --set BR1,BR7 --time 10 --threads 4` | Akademik test problemlerini çözer. `--support` her kutunun altını tam destekler. Program klasöründe çalıştırın ya da `--data` ile problemlerin yerini verin |

`--threads` aynı anda kaç işlemci çekirdeği kullanılacağını söyler. `plan` komutundaki `--time` duvar saatidir; `bench` komutunda her problemin işlemci süresidir.

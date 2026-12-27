# Ölçüm verisi: kaynaklar, özet değerleri ve lisans

İndirme tarihi: 22 Aralık 2026. Dosyaların içeriği değiştirilmedi.

## Dosyalar

| Dosya | İçerik | Kaynak | Bayt | SHA-256 |
|---|---|---|---:|---|
| `thpack1.txt` | BR1: 100 problem, 3 kutu türü | OR-Library | 9188 | `d6f0b99b4cc6e51c5753565b175a778a40422dc92cffee3204bf16cc1d23f341` |
| `thpack2.txt` | BR2: 100 problem, 5 kutu türü | OR-Library | 13427 | `a31e6400d46926574068524172b1e38495cfd5ad6725f92c58a0af8d92721700` |
| `thpack3.txt` | BR3: 100 problem, 8 kutu türü | OR-Library | 19743 | `3359b278aa20a6874d5a63467be6064e8d489014df45f5410a7d85a852ef876d` |
| `thpack4.txt` | BR4: 100 problem, 10 kutu türü | OR-Library | 24040 | `9668bae0abd2ad513c6f8bcb5ed8845c4526f08b452f1b7fa9426b6990fbc4d6` |
| `thpack5.txt` | BR5: 100 problem, 12 kutu türü | OR-Library | 28261 | `5ece29990ab5034d75728c7ee777379475b16b9218fa9dded17f327de7fa126f` |
| `thpack6.txt` | BR6: 100 problem, 15 kutu türü | OR-Library | 34430 | `5c3604cad7a47f7ee38c3c6a4e74c0e846db1eea9ca4ac637106843311abe196` |
| `thpack7.txt` | BR7: 100 problem, 20 kutu türü | OR-Library | 44743 | `43fc06212473bbb12ec575678232e444e021642cec7b649be1d43282edec7f2a` |
| `thpack8.txt` | Loh ve Nee: 15 tek konteyner problemi | OR-Library | 2963 | `fcda8cfac55592c41095efcab55f362bb3866eb25ad2d7192e6bfdce9629eae2` |
| `thpack9.txt` | IMM (Ivancic, Mathur, Mohanty): 47 çok konteynerli problem | OR-Library | 3818 | `a4f5e3a748709217cdc749f7d27940f15b9f2a31b3e840e725642237036f82cc` |
| `BR8.txt` | BR8: 100 problem, 30 kutu türü | OR-Datasets | 65761 | `5c9824780eca22aab9298e2ef45c5d181e7a7a96129943addc79a0118287902b` |
| `BR9.txt` | BR9: 100 problem, 40 kutu türü | OR-Datasets | 86975 | `49926c26aff96b2dcfe3f98c162edb1f3666de41ed3e043718c866d03b55eeca` |
| `BR10.txt` | BR10: 100 problem, 50 kutu türü | OR-Datasets | 113518 | `8097a2f5d82470f7c5d7f196e16447f140048dd51f5a7c22dbc282ddfe759b02` |
| `BR11.txt` | BR11: 100 problem, 60 kutu türü | OR-Datasets | 135763 | `7bd31f975a0460ca1051e4e28f649fdb42eac2fb0c732869e03fdfa81241ce04` |
| `BR12.txt` | BR12: 100 problem, 70 kutu türü | OR-Datasets | 158013 | `c7d0e32666c176b015b77e27e0d555ce6d5d1a88691bd869b53b78c106dda54d` |
| `BR13.txt` | BR13: 100 problem, 80 kutu türü | OR-Datasets | 180263 | `d2a454cf60198d4ed1acf6b9a613f6f9f94f610bb3bc7e00e1c52f84528bc121` |
| `BR14.txt` | BR14: 100 problem, 90 kutu türü | OR-Datasets | 202515 | `bd036b3ddabaa47a4692c67419717e5980d1684f9a1f8b0ed6c9d50fb92bb90f` |
| `BR15.txt` | BR15: 100 problem, 100 kutu türü | OR-Datasets | 224964 | `598dc5d805000c856b2c802296633a11ff90e7bdb849c72d00212272cc3a2f6f` |

`thpack1.txt` BR1 setidir (3 kutu türü). Tek kutu türlü BR0 seti ayrı bir settir ve bu klasörde yoktur. BR1–BR15 ortalamasına BR0 katılmaz.

## Nereden alındı

- **OR-Library:** `https://people.brunel.ac.uk/~mastjjb/jeb/orlib/files/thpack1.txt` … `thpack9.txt`. Açıklama sayfası: <https://people.brunel.ac.uk/~mastjjb/jeb/orlib/thpackinfo.html>
- **OR-Datasets:** <https://github.com/Oscar-Oliveira/OR-Datasets>, sürüm `e2e151cf241ab97d860f657cbfe515232e7096d7` (9 Eylül 2025), `Cutting-and-Packing/3D/Datasets/BR/original.zip` içindeki `original/BR8.txt` … `original/BR15.txt`. Zip dosyasının SHA-256 değeri: `5cc9fa6d48a01ccf840f450f93887ede13b11d68b5dd821af23326219887eab3`

BR1–BR7 setlerini Bischoff ve Ratcliff (1995), BR8–BR15 setlerini Davies ve Bischoff (1999) tanımladı.

## Dosya biçimi

Bütün sayılar tam sayıdır ve boşlukla ayrılır. BR8–BR15 dosyalarında satır sonu CRLF, `thpack` dosyalarında LF'dir.

1. İlk satır: problem sayısı.
2. Her problem için: problem numarası ve üretici tohumu (`thpack8` ve `thpack9` dosyalarında tohum yoktur).
3. Konteyner boyu, eni, yüksekliği. BR setlerinde hep `587 233 220`.
4. Kutu türü sayısı.
5. Her tür için 8 sayı: tür numarası, boyut, bayrak, boyut, bayrak, boyut, bayrak, adet. Bayrak 1 ise o boyut dik (yukarı doğru) durabilir.

## Bilinen hata: `thpack9.txt`

107, 113 ve 119. satırlarda (18, 19 ve 20. problemlerin 3. kutu türü) bir bayrak eksiktir. Hata OR-Library'deki özgün dosyadadır.

```
dosyadaki satır : 3 6 1 9 12 1 20      (7 sayı)
olması gereken  : 3 6 1 9 1 12 1 20    (8 sayı)
```

- Sayıları sırayla okuyan bir okuyucu 18. problemden sonra kayar. Bu yüzden `crates/loadplan-core/src/bench.rs` içindeki `parse_imm` dosyayı satır satır okur ve 7 sayılı bir tür satırında 4. sayıdan sonra `1` ekler. Dosyanın kendisini değiştirmeyin.
- Düzeltmenin kanıtı: eklemeden sonra 47 problemin hacim alt sınırı CIRRELT-2018-26 raporunun Table 3 değerleriyle 47/47 aynı çıkıyor (toplam 579). Dosyadaki sağlam 151 tür satırının hepsinde bayraklar `1 1 1`.
- Bozuk satırları atlamayın: 18, 19 ve 20. problemler o zaman gerçekte olduğundan az konteynere sığar ve toplam yanlış biçimde iyi görünür.

## Yapılan denetimler

| Denetim | Sonuç |
|---|---|
| BR1–BR15: her sette 100 problem, 1'den 100'e sıralı | geçti |
| Kutu türü sayısı: 3, 5, 8, 10, 12, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100 | geçti |
| Tohumlar: her sette 2502505'ten 2512405'e, 100'er artarak | geçti |
| Kutuların toplam hacmi konteyner hacmini aşmıyor (set ortalaması %99,4–%99,6) | geçti |
| BR1–BR7: OR-Library `thpack1–7` ile OR-Datasets, Metasolver ve CLP-Datasets depoları | 0 farklı problem |
| BR8–BR10: OR-Library `br.zip` ile aynı üç depo | 0 farklı problem |
| BR11–BR15: OR-Datasets, Metasolver ve CLP-Datasets depoları birbiriyle | 0 farklı problem |
| `parse_br` (projedeki okuyucu) 15 dosyanın hepsini okuyor | geçti |
| `parse_imm` (projedeki okuyucu) `thpack9.txt` dosyasını okuyor, hacim alt sınırlarının toplamı 579 | geçti |

Karşılaştırmada kullanılan kaynaklar:

- OR-Library `br.zip` (br1–br10): `https://people.brunel.ac.uk/~mastjjb/jeb/orlib/files/br.zip`, SHA-256 `6542235f06a39ff0ebaab5481a7385e76eee8450802e567982cb0a3b912a13cc`
- <https://github.com/rilianx/Metasolver>, sürüm `79c8e67ee16e960aaeaa8606667ffa92ac709a55` (GPLv3; yalnız karşılaştırma için kullanıldı, buradan dosya alınmadı)
- <https://github.com/kcliu2/CLP-Datasets>, sürüm `df203baa2a7d1e34f0c6db036cd162c94928aad1` (lisans dosyası yok; yalnız karşılaştırma için kullanıldı)

BR11–BR15 için OR-Library'de resmî kopya bulunamadı. Üç depo aynı ilk siteden (`computational-logistics.org`) beslenmiş olabilir; o site 22 Aralık 2026'da açılmadı ve kendi kullanım koşulları okunamadı.

## Lisans

Veriler ölçüm içindir ve programın parçası değildir. Bu deponun lisansı onları kapsamaz; aşağıdaki iki bildirim geçerlidir.

### OR-Library (`thpack1.txt` … `thpack9.txt`)

Kaynak: <https://people.brunel.ac.uk/~mastjjb/jeb/orlib/legal.html>. Sayfanın sözü: "All of the material available from OR-Library is freely available for use. As such the MIT licence, reproduced below, applies"

> Copyright (c) (2010) (J E Beasley}
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### OR-Datasets (`BR8.txt` … `BR15.txt`)

Kaynak: deponun `LICENSE` dosyası. Bildirim derlemenin sahibinindir; yükleri Davies ve Bischoff (1999) tanımladı, onlardan ayrı bir izin metni bulunamadı.

> MIT License
>
> Copyright (c) 2018 Óscar António Maia de Oliveira
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

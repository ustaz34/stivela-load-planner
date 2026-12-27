# Akademik ölçütler: konteyner yükleme

Bütün kaynaklar 22 Aralık 2026'da açılıp okundu. 23 Aralık 2026'da bütün değerler kaynak tablolarla ikinci kez karşılaştırıldı, ortalamalar yeniden hesaplandı.

Ölçüm verisi `bench/data/` klasöründe.

## Kısa sonuç

- **Hakemli yayınlarda en iyi sonuç BSG-VCS yöntemine ait.** BR1–15 ortalaması tam destekle **%93,92**, desteksiz **%96,37**. Ölçümde problem başına 3600 saniye verilmiş.
- **Her grubun ayrı ayrı en iyisi alınırsa** tam destekle ortalama %93,93, BR8–15 için %92,54 olur: BR15'te MLTrS %90,59 ile BSG-VCS'nin (%90,47) önündedir, öbür 14 grupta BSG-VCS. README ve site bu sütunu kullanır.
- **Desteksiz yüklemede hakem onayı almamış daha yeni bir sonuç var** (Araya, Kasım 2026): 30 saniyede %96,31, 500 saniyede 300 problemde %96,62.
- **Problem başına yaklaşık 2–10 dakika çalışan iyi yöntemler** tam destekle %92,2–92,9, desteksiz %94,5–95,4 doluluğa ulaşıyor.
- **Tam destek kuralı doluluğu düşürüyor.** BSG-VCS'te kayıp BR1–7'de 1,3, BR8–15'te 3,5 puan. İki tür sonuç aynı tabloda karıştırılmamalı.
- **%100 hedeflenemez.** Kutuların toplam hacmi zaten konteynerin ortalama %99,5'i kadar.
- **Yayımcısının kendi ölçümü:** Vega 3D, 14 Aralık 2026 tarihli raporunda tam destekle %92,147 ve problem başına 0,28 saniye bildiriyor. Bağımsız doğrulaması yok.
- **IMM setinde en iyi bilinen toplam 688 konteyner.** Tam destekle problem başına en iyilerin toplamı 691, tek bir yöntemin en iyisi 693.
- **`thpack9.txt` dosyasında üç bozuk satır var.** Projedeki `parse_imm` onları okurken onarır. Ayrıntı aşağıda.

## Ölçüm setleri ve kurallar

- **BR1–BR15:** Her sette 100 problem, tek konteyner (587 × 233 × 220 cm). Amaç, sığan kutuların toplam hacmini en büyük yapmak. BR1'de 3, BR15'te 100 kutu türü var.
- **BR0:** Tek kutu türlü ayrı bir set. BR1 değildir ve BR1–15 ortalamasına girmez.
- **IMM:** 47 problem. Bütün kutular yüklenir, amaç konteyner sayısını en aza indirmek.
- **Yön kuralı:** Her kutunun hangi boyutunun dik durabileceği veride yazılı. Sonuçların çoğunda bu kurala uyulduğu kaynakta yazıyor. G2LA, HBS, Lim 2003 ve Tabu 1998 için kaynak bunu ayrıca yazmıyor. NSGA-II/E-DBLF (IJCIS 2026) kuralı hiç uygulamıyor.
- **Tam destek:** Yerde durmayan her kutunun tabanı tamamen başka kutuların üstünde olmalı.
- **Desteksiz:** Bu kural aranmaz; kutunun tabanı kısmen boşta kalabilir.
- **Ara kurallar:** Bazı sonuçlar %55, %70 ya da %75 destekle veya statik denge kuralıyla ölçülmüş. Bunlar ayrı bir tabloda ve iki ana tabloyla karşılaştırılamaz.

Makaleler kuralları farklı numaralar. Çoğunda C1 yön, C2 tam destektir; Fanslau ve Bortfeldt'te C1 giyotin kesim, C2 tam destek, C3 yöndür. Soft Computing 2026 makalesinde C2 yön, C6 destektir.

## Tam destekli sonuçlar

Değerler ortalama hacim doluluğudur (%). "Birincil", yöntemi geliştiren ya da ölçümü yapan yazarların kendi yayını; "ikincil", başka yazarların aktardığı değer demektir.

| Yöntem | Yıl | BR1–7 | BR8–15 | BR1–15 | Süre, saniye | Kaynak türü |
|---|---:|---:|---:|---:|---|---|
| [BSG-VCS (Araya, Guerrero, Nuñez 2017), rerun by Liu et al. 2025](https://lirias.kuleuven.be/retrieve/eac257a3-7bff-47c0-8ab5-557899d88eca), Table 3 | 2017 | 95,52 | 92,53 | 93,92 | 3600 (sınır) | birincil |
| [BSG-CLP beam search (Araya, Riff 2014)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.4 (süre: 6.5) | 2014 | 94,74 | 91,23 | 92,87 | 150 (ort. ya da sınır) | ikincil |
| [CLA-SS(W) (Ramos et al. 2016)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.4 (süre: 6.5) | 2016 | 94,32 | 91,51 | 92,82 | 146 (ort.) | birincil |
| [HBMLS simple+composite blocks (Zhang, Peng, Leung 2012)](https://iopscience.iop.org/article/10.1088/1757-899X/392/6/062149/pdf), Table 4 | 2012 | 94,63 | 91,22 | 92,81 | 519 (ort.) | ikincil |
| [MLHS (Zhang, Peng, Zhang 2012)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1, 2 | 2012 | 94,69 | 90,89 | 92,66 | – | ikincil |
| [HBMLS composite blocks (Zhang, Peng, Leung 2012)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.4 (süre: 6.5) | 2012 | 94,27 | 91,19 | 92,63 | 519 (ort.) | ikincil |
| [ID-GLTS (Zhu, Lim 2012)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.4 (süre: 6.5) | 2012 | 94,51 | 90,56 | 92,40 | 150 (ort. ya da sınır) | ikincil |
| [CLA-SS(S) (Ramos et al. 2016)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.4 | 2016 | 93,67 | 91,18 | 92,34 | – | birincil |
| [MLTrS (Liu et al. 2020)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1, 2 | 2020 | 93,61 | 91,24 | 92,34 | BR1–7: 500; BR8–15: 100·√N (N = kutu türü sayısı; birim yazılmamış) | birincil |
| [BRKGA (Gonçalves, Resende 2012)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 4, 6 | 2012 | 94,53 | 90,23 | 92,24 | 232 (ort.) | birincil |
| [Vega 3D v13.2 (VegaLoad, vendor report 2026-12-14)](https://zenodo.org/records/25198749), Table 2 | 2026 | 94,28 | 90,28 | 92,15 | 0,3 (sınır) | satıcı |
| [HBMLS simple blocks (Zhang, Peng, Leung 2012)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.4 (süre: 6.5) | 2012 | 94,46 | 89,98 | 92,07 | 519 (ort.) | ikincil |
| [CLTRS packing variant (Fanslau, Bortfeldt 2010)](https://www.fernuni-hagen.de/wirtschaftswissenschaft/forschung/download/beitraege/db426.pdf), Table 3, 4 | 2010 | 94,22 | 89,88 | 91,91 | 320 (ort.) | birincil |
| [HSA hybrid simulated annealing (Zhang et al. 2009)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1, 2 | 2009 | 93,30 | 87,98 | 90,46 | – | ikincil |
| [Parallel GA (Gehring, Bortfeldt 2002)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 4 | 2002 | 90,43 | 87,69 | 88,97 | 183 (ort.) | ikincil |
| [Hybrid TS (Liu et al. 2011)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 2.7 | 2011 | 90,08 | 87,34 | 88,62 | – | ikincil |
| [Hybrid GA (Bortfeldt, Gehring 2001)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 4 | 2001 | 90,06 | 87,34 | 88,61 | 316 (ort.) | ikincil |
| [GRASP (Moura, Oliveira 2005)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 4 | 2005 | 89,73 | 84,13 | 86,74 | 69 (ort.) | ikincil |
| [loadwise, 100% support (open source, 2026)](https://github.com/NAMAN-VERMA-02/loadwise), results/br_summary.md | 2026 | 87,49 | 79,82 | 83,40 | 16,8 (ort.) | birincil |
| [Bischoff, Janetz, Ratcliff heuristic (1995)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 5 | 1995 | 81,97 | 78,59 | 80,17 | – | ikincil |
| [Bischoff, Ratcliff heuristic (1995)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 5 | 1995 | 83,38 | 75,55 | 79,20 | – | ikincil |
| [BBCP block-building constraint programming, CP-SAT 9.10 (Liu et al. 2025)](https://lirias.kuleuven.be/retrieve/eac257a3-7bff-47c0-8ab5-557899d88eca), Table 3 | 2025 | 83,26 | 57,69 | 69,62 | 3600 (sınır) | birincil |
| [AAR2 constructive heuristic, time-limited (de Araújo, Armentano 2007)](https://www.scielo.br/j/pope/a/GWkgqXrxb5jCbwCdTdRL6zz/?lang=en&format=pdf), Table 9 | 2007 | 92,65 | – | – | 52 (ort.) | birincil |
| [HYB serial SA+TS, 100% support (Mack, Bortfeldt, Gehring 2004)](https://scispace.com/pdf/a-parallel-hybrid-local-search-algorithm-for-the-container-3ehf4ok3ku.pdf), Section 6.5 (metin) | 2004 | 92,41 | – | – | – | birincil |
| [PTSA parallel tabu search, 100% support (Bortfeldt, Gehring, Mack 2003)](https://scispace.com/pdf/a-parallel-tabu-search-algorithm-for-solving-the-container-2aiqn7yem9.pdf), Section 5.3 (metin) | 2003 | 92,20 | – | – | 600 (sınır) | birincil |
| [AAR2 constructive heuristic (de Araújo, Armentano 2007)](https://www.scielo.br/j/pope/a/GWkgqXrxb5jCbwCdTdRL6zz/?lang=en&format=pdf), Table 7 | 2007 | 90,97 | – | – | 0,29 (ort.) | birincil |
| [Tabu search (Bortfeldt, Gehring 1998)](https://www.scielo.br/j/pope/a/GWkgqXrxb5jCbwCdTdRL6zz/?lang=en&format=pdf), Table 9 | 1998 | 90,87 | – | – | – | ikincil |
| [Bischoff heuristic (2006)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 5 | 2006 | 90,55 | – | – | 210 (ort.) | ikincil |
| [Greedy + tree search (Eley 2002)](https://scispace.com/pdf/a-parallel-hybrid-local-search-algorithm-for-the-container-3ehf4ok3ku.pdf), Table 4 | 2002 | 88,75 | – | – | 600 (sınır) | ikincil |
| [Branch and bound (Terno et al. 2000)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 4 | 2000 | 88,51 | – | – | – | ikincil |
| [Genetic algorithm (Gehring, Bortfeldt 1997)](https://scispace.com/pdf/a-parallel-tabu-search-algorithm-for-solving-the-container-2aiqn7yem9.pdf), Table 5 | 1997 | 87,51 | – | – | – | birincil |
| [Hybrid tabu search (Akarsu, Küçükdeniz 2024)](https://dergipark.org.tr/en/download/article-file/4725294), Table 1 | 2024 | 86,97 | – | – | 300 yineleme; süre yazılmamış | birincil |

- Terno ve ark. (2000) sonucunun destek türü çelişkili; ayrıntı "Kaynaklar arası çelişkiler" bölümünde.
- HYB ve PTSA'nın %100 destekli sonuçları için makaleler yalnız BR1–7 ortalamasını yazıyor.
- Yön kuralı, Tabu 1998 dışındaki bütün satırlar için kaynakta yazıyor.

## Desteksiz sonuçlar

| Yöntem | Yıl | BR1–7 | BR8–15 | BR1–15 | Süre, saniye | Kaynak türü |
|---|---:|---:|---:|---:|---|---|
| [BSG-VCS (Araya, Guerrero, Nuñez 2017), rerun by Liu et al. 2025](https://lirias.kuleuven.be/retrieve/eac257a3-7bff-47c0-8ab5-557899d88eca), Table 1 | 2017 | 96,80 | 95,99 | 96,37 | 3600 (sınır) | birincil |
| [BSG-CLP beam search (Araya, Riff 2014)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.3 (süre: 6.5) | 2014 | 96,10 | 94,78 | 95,40 | 500 (ort. ya da sınır) | ikincil |
| [ID-GLTS (Zhu, Lim 2012)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.3 (süre: 6.5) | 2012 | 95,90 | 94,17 | 94,98 | 500 (ort. ya da sınır) | ikincil |
| [G2LA / six elements (Zhu, Oon, Lim, Weng 2012)](https://iopscience.iop.org/article/10.1088/1757-899X/392/6/062149/pdf), Table 4 | 2012 | 95,72 | 93,83 | 94,71 | – | ikincil |
| [CLA-SS(W) (Ramos et al. 2016)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.3 (süre: 6.5) | 2016 | 95,58 | 93,95 | 94,71 | 274 (ort.) | birincil |
| [BRKGA (Gonçalves, Resende 2012)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 5, 6 | 2012 | 95,74 | 93,49 | 94,54 | 147 (ort.) | birincil |
| [HBMLS simple+composite blocks (Zhang, Peng, Leung 2012)](https://iopscience.iop.org/article/10.1088/1757-899X/392/6/062149/pdf), Table 4 | 2012 | 95,35 | 93,82 | 94,53 | 597 (ort.) | ikincil |
| [CLA-SS(S) (Ramos et al. 2016)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.3 | 2016 | 95,02 | 93,90 | 94,42 | – | birincil |
| [MLHS (Zhang, Peng, Zhang 2012)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1, 2 | 2012 | 95,34 | 93,59 | 94,41 | – | ikincil |
| [HBMLS composite blocks (Zhang, Peng, Leung 2012)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.3 (süre: 6.5) | 2012 | 94,77 | 93,80 | 94,25 | 597 (ort.) | ikincil |
| [HBMLS simple blocks (Zhang, Peng, Leung 2012)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.3 (süre: 6.5) | 2012 | 95,18 | 92,80 | 93,91 | 597 (ort.) | ikincil |
| [CLTRS cutting variant (Fanslau, Bortfeldt 2010)](https://www.fernuni-hagen.de/wirtschaftswissenschaft/forschung/download/beitraege/db426.pdf), Table 3, 4 | 2010 | 95,02 | 92,88 | 93,88 | 320 (ort.) | birincil |
| [MLTrS (Liu et al. 2020)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1, 2 | 2020 | 93,88 | 93,61 | 93,74 | BR1–7: 600; BR8–15: 150·√N (N = kutu türü sayısı; birim yazılmamış) | birincil |
| [VNS (Parreño, Alvarez-Valdes, Oliveira, Tamarit 2010)](https://www.uv.es/sestio/TechRep/tr04-07.pdf), Table 5 (teknik rapor TR 04-07) | 2010 | 94,53 | 91,46 | 92,89 | 296 (ort.) | birincil |
| [Fit degree algorithm FDA (He, Huang 2011)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1, 2 | 2011 | 93,53 | 91,91 | 92,67 | – | ikincil |
| [GRASP maximal-space, 5000 iterations (Parreño et al. 2008)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 5 | 2008 | 92,94 | 89,39 | 91,05 | 101 (ort.) | birincil |
| [BBCP block-building constraint programming, CP-SAT 9.10 (Liu et al. 2025)](https://lirias.kuleuven.be/retrieve/eac257a3-7bff-47c0-8ab5-557899d88eca), Table 1 | 2025 | 93,31 | 88,82 | 90,92 | 3600 (sınır) | birincil |
| [Heuristic beam search HBS (He, Huang 2010)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 5 | 2010 | 90,02 | 90,15 | 90,09 | – | ikincil |
| [CP coordinate model, CP-SAT 9.10 (Liu et al. 2025)](https://lirias.kuleuven.be/retrieve/eac257a3-7bff-47c0-8ab5-557899d88eca), Table 1 | 2025 | 87,43 | 87,63 | 87,54 | 3600 (sınır) | birincil |
| [GRASP maximal-space, 200000 iterations (Parreño et al. 2008)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 6 (teknik rapor TR 03-07) | 2008 | 93,82 | – | – | 302 (ort.) | birincil |
| [GRASP maximal-space, 50000 iterations (Parreño et al. 2008)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 6 | 2008 | 93,53 | – | – | 77 (ort.) | birincil |
| [Caving degree A2 (Huang, He 2009)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 2 | 2009 | – | 87,97 | – | – | ikincil |
| [Greedy heuristic (Lim, Rodrigues, Wang 2003)](https://mauricio.resende.info/doc/brkga-pack3d.pdf), Table 5 | 2003 | 87,61 | – | – | – | ikincil |

Yön kuralı G2LA, HBS ve Lim 2003 için kaynakta ayrıca yazılmamış; diğer satırların hepsinde yazıyor.

### Hakem onayı almamış sonuç

I. Araya, "Beam search with pool-based repair for the single container loading problem — code and data", 12 Kasım 2026, <https://doi.org/10.5281/zenodo.24161782>. Kayıttaki sonuçlar CC BY 4.0 lisanslıdır; ortalamalar yayımlanan ölçüm dosyasından yeniden hesaplandı. Intel Xeon E5-2620 v4, tek çekirdek, desteksiz:

| Süre | BR1–7 | BR8–15 | BR1–15 |
|---|---|---|---|
| 5 saniye | 96,43 | 95,56 | 95,96 |
| 30 saniye | 96,72 | 95,95 | 96,31 |
| 500 saniye, 300 problem | – | – | 96,62 |

## Set set hedef değerler

Karşılaştırma için bu tablo kullanılabilir. BSG-VCS 3600 saniyelik ölçüm; diğerleri için yazılan süreler 146–500 saniye.

| Set | Kutu türü | BSG-VCS desteksiz | BSG-CLP desteksiz | BRKGA desteksiz | BSG-VCS tam destek | BSG-CLP tam destek | CLA-SS(W) tam destek | BRKGA tam destek |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BR1 | 3 | 95,91 | 95,69 | 95,28 | 94,81 | 94,50 | 93,86 | 94,34 |
| BR2 | 5 | 96,72 | 96,24 | 95,90 | 95,57 | 95,03 | 94,55 | 94,88 |
| BR3 | 8 | 97,05 | 96,49 | 96,13 | 95,91 | 95,17 | 94,75 | 95,05 |
| BR4 | 10 | 97,08 | 96,31 | 96,01 | 95,81 | 94,97 | 94,63 | 94,75 |
| BR5 | 12 | 97,02 | 96,18 | 95,84 | 95,76 | 94,80 | 94,38 | 94,58 |
| BR6 | 15 | 96,99 | 96,05 | 95,72 | 95,61 | 94,65 | 94,24 | 94,39 |
| BR7 | 20 | 96,82 | 95,77 | 95,29 | 95,16 | 94,09 | 93,82 | 93,74 |
| BR8 | 30 | 96,60 | 95,33 | 94,76 | 94,41 | 93,15 | 93,16 | 92,65 |
| BR9 | 40 | 96,37 | 95,07 | 94,34 | 93,87 | 92,53 | 92,62 | 91,90 |
| BR10 | 50 | 96,18 | 94,97 | 93,86 | 93,39 | 92,04 | 92,09 | 91,28 |
| BR11 | 60 | 95,96 | 94,80 | 93,60 | 92,83 | 91,40 | 91,56 | 90,39 |
| BR12 | 70 | 95,83 | 94,64 | 93,22 | 92,34 | 90,92 | 91,28 | 89,81 |
| BR13 | 80 | 95,74 | 94,59 | 92,99 | 91,75 | 90,51 | 90,93 | 89,27 |
| BR14 | 90 | 95,66 | 94,49 | 92,68 | 91,14 | 89,93 | 90,38 | 88,57 |
| BR15 | 100 | 95,59 | 94,37 | 92,46 | 90,47 | 89,33 | 90,08 | 87,96 |

MDPI 2019 makalesi BR1 ve BR2'nin 200 problemi için dört yöntemin sonuçlarını **tek tek** veriyor (tam destek). Dört yöntemin en iyisi alındığında ortalama BR1'de %95,17, BR2'de %95,50.

## Destek kuralının bedeli

- Ramos tezi: "The average difference of all algorithms for classes BR1 to BR7 is 1.03% and for classes BR8 to BR15 is 3.17%."
- Aynı tez, bunun karşılığını da yazıyor: "4% of the volume of a 20-foot container is around 1.35 m3 of space".
- Statik denge, tam desteğin yerine geçebilecek bir ara kuraldır: kutunun ağırlık merkezi, destek noktalarının çevrelediği alanın içinde kalır; tabanın tamamının dolu olması gerekmez. Aynı yöntemde (CLA-SS(W)) ortalama %92,82'den %93,92'ye çıkıyor.

Aşağıdaki sonuçlar ne "tam destek" ne "desteksiz" sayılır:

| Yöntem | Destek kuralı | BR1–7 | BR8–15 | BR1–15 | Kaynak türü |
|---|---|---:|---:|---:|---|
| [CLA-SS(W), static mechanical equilibrium (Ramos et al. 2016)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.6 | statik denge | 95,30 | 92,70 | 93,92 | birincil |
| [CLA-SS(S), static mechanical equilibrium (Ramos et al. 2016)](https://repositorio-aberto.up.pt/bitstreams/a12f6a28-a468-49d3-8ca9-7a735c88b456/download), Table 6.6 | statik denge | 94,79 | 93,13 | 93,91 | birincil |
| [L-TRS, full support + guillotine cutting (Liu et al. 2017)](https://iopscience.iop.org/article/10.1088/1757-899X/392/6/062149/pdf), Table 5 | tam destek + giyotin kesim | 91,98 | 90,98 | 91,45 | ikincil |
| [Balanced loading heuristic (Zhang et al. 2025, TSE)](https://doi.org/10.1093/tse/tdaf078), Table 1 | belirsiz | 90,90 | 91,36 | 91,15 | birincil |
| [NSGA-II* multi-objective (Soft Computing 2026)](https://link.springer.com/article/10.1007/s00500-026-11587-2), Table 3 | taban alanının en az %75'i | 90,34 | 90,04 | 90,18 | birincil |
| [loadwise, 70% support (open source, 2026)](https://github.com/NAMAN-VERMA-02/loadwise), results/br_summary.md | taban alanının en az %70'i | 89,46 | 86,36 | 87,81 | birincil |
| [NSGA-II/E-DBLF (IJCIS 2026)](https://link.springer.com/article/10.1007/s44196-026-01471-0), Table 6, 7 | yok; yön kuralı da yok | 87,36 | 88,12 | 87,76 | birincil |
| [PHYB.XL parallel hybrid (Mack et al. 2004)](https://scispace.com/pdf/a-parallel-hybrid-local-search-algorithm-for-the-container-3ehf4ok3ku.pdf), Table 3 | iki yatay boyutun en az %55'i | 93,78 | – | – | birincil |
| [PHYB parallel SA+TS (Mack, Bortfeldt, Gehring 2004)](https://scispace.com/pdf/a-parallel-hybrid-local-search-algorithm-for-the-container-3ehf4ok3ku.pdf), Table 3 | iki yatay boyutun en az %55'i | 93,20 | – | – | birincil |
| [HYB serial SA+TS (Mack, Bortfeldt, Gehring 2004)](https://scispace.com/pdf/a-parallel-hybrid-local-search-algorithm-for-the-container-3ehf4ok3ku.pdf), Table 3 | iki yatay boyutun en az %55'i | 92,86 | – | – | birincil |
| [PTSA parallel tabu search (Bortfeldt, Gehring, Mack 2003)](https://scispace.com/pdf/a-parallel-tabu-search-algorithm-for-solving-the-container-2aiqn7yem9.pdf), Table 5, 6 | iki yatay boyutun en az %55'i | 92,65 | – | – | birincil |
| [Tabu search, second series (Bortfeldt, Gehring 1998)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 5 | belirsiz | 91,26 | 83,55 | 87,15 | ikincil |
| [Genetic algorithm, second series (Gehring, Bortfeldt 1997)](https://www.uv.es/sestio/TechRep/tr03-07.pdf), Table 5 | belirsiz | 88,30 | 84,71 | 86,39 | ikincil |

- **PTSA, HYB ve PHYB desteksiz değildir.** Başka makalelerin tabloları bunları desteksiz grupta gösteriyor, ama yöntemin yazarları %55 destek kuralı kullandıklarını yazıyor. Aynı yazarlar %100 destekle BR1–7 ortalamasını PTSA için %92,2, HYB için %92,41 veriyor.
- **TSE 2025 yönteminin bu testte tam destekli olup olmadığı belirsiz.** Makale tam desteği yığma kurallarının içinde sayıyor ve standart testlerde yığma kurallarını kapattığını yazıyor.
- **"Second series" satırları** Parreño raporunun GA (1997) ve Tabu (1998) için bastığı daha yüksek değerlerdir. Rapor bunlara tam destekli diyor, ama diğer kaynaklar tam destek için daha düşük değerler veriyor.

## Ağırlık dengesi eklenince

Yalnız hacme bakan yöntemler yükü dengesiz bırakabiliyor: BRKGA'da 1500 problemin 494'ü denge kuralına uymuyor. TSE 2025 makalesinin Table 1 karşılaştırması ([kaynak](https://doi.org/10.1093/tse/tdaf078)):

| Yöntem | BR1–15 | Denge kuralına uymayan problem (1500 içinde) |
|---|---:|---:|
| BRKGA (Gonçalves, Resende 2012), no balance rule | 92,28 | 494 |
| Multi-population BRKGA with load balance (Ramos et al. 2018) | 92,17 | 27 |
| Mixed light/heavy balanced loading (Lei et al.) | 90,73 | 0 |
| Balanced loading heuristic (Zhang et al. 2025) | 91,15 | 4 |

Table 2'ye göre tam desteği de içeren yığma kuralını iki BRKGA yöntemi kısmen sağlıyor, Lei ve ark. sağlamıyor. Önerilen yöntem sağlıyor, ama bu kural BR testinde kapatılmış. Bu yüzden tablo tam destekli sonuçlarla doğrudan karşılaştırılamaz.

Makale, adını vermediği bir ticari yükleme aracını da 150 karışık yük probleminde denemiş: araç ortalama %83,58, önerilen yöntem aynı kurallarla %88,35 doldurmuş.

## IMM sonuçları

| Yöntem | Toplam konteyner | Destek | Kaynak |
|---|---:|---|---|
| Kurpel, Scarpin, Pécora Junior, Schenekemberg, Coelho (CIRRELT-2018-26) | 688 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Zhu, Huang, Lim 2012 | 691 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Che, Huang, Lim, Zhu 2011 | 692 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Lim, Zhang 2005 (LZG) | 694 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| MSLS multi-start local search (Takahara 2008) | 698 | taban alanının en az %50'si | [Table 1](https://www.intechopen.com/chapters/5857) |
| Takahara 2006 | 698 | yazılmamış | [Table 1](https://www.intechopen.com/chapters/5857) |
| Eley 2003 | 699 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Bortfeldt 2000 | 705 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Ivancic, Mathur, Mohanty 1989 | 763 | yok | [Table 4](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Bischoff, Janetz, Ratcliff 1995 | 763 | yazılmamış | [Table 1](https://www.intechopen.com/chapters/5857) |
| Bischoff, Ratcliff 1995 | 777 | yazılmamış | [Results](https://www.ibr.cs.tu-bs.de/alg/packlib/article/imm-ipbha-89.shtml) |
| Kurpel et al. (CIRRELT-2018-26) | 693 | tam | [Table 5](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Zhu, Huang, Lim 2012, with stability | 693 | tam | [Table 5](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Eley 2002, parallel strategy | 721 | tam | [Table 5](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |
| Eley 2002, sequential strategy | 733 | tam | [Table 5](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) |

CIRRELT raporundan alınan "yok" bilgisi şu cümleye dayanıyor: "Only the tree search heuristics with sequential and parallel strategy of Eley [9] and the column generation procedure of Zhu et al. [26] include the practical consideration of stability." Bu sette yön kuralı bağlayıcı değil.

Eley 2002 için 716 toplamı da dolaşıyor (Takahara, PackLib²). CIRRELT raporundaki 721 ile farkı yalnız 18, 19 ve 20. problemlerde. Bunlar veri dosyasında satırı bozuk olan problemler; 716 büyük olasılıkla eksik veriyle bulunmuş. CIRRELT daha güvenilir, çünkü alt sınırları düzeltilmiş veriyle 47 problemin hepsinde tutuyor.

Problem başına en iyi bilinen değerler:

| Problem | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| En iyi, desteksiz | 25 | 9 | 19 | 26 | 51 | 10 | 16 | 4 | 19 | 55 | 16 | 53 | 25 | 27 | 11 | 26 |
| En iyi, tam destek | 25 | 10 | 19 | 26 | 51 | 10 | 16 | 4 | 19 | 55 | 16 | 53 | 25 | 27 | 11 | 26 |
| Alt sınır | 19 | 7 | 19 | 26 | 46 | 10 | 16 | 4 | 16 | 37 | 14 | 45 | 20 | 27 | 11 | 21 |
| **Problem** | **17** | **18** | **19** | **20** | **21** | **22** | **23** | **24** | **25** | **26** | **27** | **28** | **29** | **30** | **31** | **32** |
| En iyi, desteksiz | 7 | 2 | 3 | 5 | 20 | 8 | 19 | 5 | 5 | 3 | 4 | 9 | 16 | 22 | 12 | 4 |
| En iyi, tam destek | 7 | 2 | 3 | 5 | 20 | 8 | 20 | 5 | 5 | 3 | 4 | 9 | 17 | 22 | 12 | 4 |
| Alt sınır | 7 | 2 | 3 | 4 | 17 | 8 | 17 | 5 | 4 | 3 | 4 | 9 | 15 | 18 | 11 | 4 |
| **Problem** | **33** | **34** | **35** | **36** | **37** | **38** | **39** | **40** | **41** | **42** | **43** | **44** | **45** | **46** | **47** | |
| En iyi, desteksiz | 4 | 8 | 2 | 14 | 23 | 45 | 15 | 8 | 15 | 4 | 3 | 3 | 3 | 2 | 3 | |
| En iyi, tam destek | 4 | 8 | 2 | 14 | 23 | 45 | 15 | 8 | 15 | 4 | 3 | 3 | 3 | 2 | 3 | |
| Alt sınır | 4 | 7 | 2 | 10 | 12 | 25 | 12 | 7 | 14 | 4 | 3 | 3 | 2 | 2 | 3 | |

Desteksiz değerlerin 43'ünün en iyi olduğu kanıtlı; kanıtsız kalanlar 25, 30, 31 ve 45. Tam destekli 47 değerin 37'si kanıtlı.

## Veri dosyaları ve denetim

- BR1–BR15'in hepsi denetimden geçti: her sette 100 problem, kutu türü sayıları 3, 5, 8, 10, 12, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100.
- `thpack1.txt` 3 kutu türlü, yani BR1. BR0 ile karışmadı.
- Projedeki `parse_br`, 15 dosyanın hepsini doğru okuyor.
- BR1–BR15 dosyalarındaki 177.900 yön bayrağının hepsi tek bir orana uyuyor: bir boyut, diğer iki boyutun küçüğünün 2 katından kısaysa dik durabilir.
- `thpack9.txt` 107, 113 ve 119. satırlarda bir bayrak eksik (`3 6 1 9 12 1 20`). `parse_imm` satır satır okur ve eksik `1` bayrağını ekler: `3 6 1 9 1 12 1 20`. Ekleme sonrası hacim alt sınırları CIRRELT Table 3 ile 47/47 aynı; bu, ölçü ve adetlerin doğru okunduğunu gösterir. Bayrağın 1 olduğunu ise dosyadaki sağlam 151 satırın hepsinin `1 1 1` olması ve Huang ile He'nin (2009) bu problemleri "without-orientation-constraint" diye anması gösteriyor.
- Lisans, SHA-256 değerleri ve bütün denetimler: `bench/data/SOURCES.md`.

## Vega 3D üzerine not

[Vega 3D raporu](https://zenodo.org/records/25198749) (Zenodo, 14 Aralık 2026, sürüm 13.2) bir satıcı belgesidir. Kod kapalı; set değerlerinden yalnız BR15 yazılmış (%87,83).

- Rapordaki "BRKGA'dan 11,84 puan iyi" ifadesi, 0,5 saniyeyle sınırlanmış kendi BRKGA uyarlamalarına göredir (%80,31). BRKGA'nın yayımlanmış sonucu tam destekle %92,24.
- Raporda BSG-VCS (%93,92) anılmıyor.
- Metindeki üç fark raporun kendi Table 2'siyle tutmuyor: +0,777, +0,502 ve +1,099 puan yazıyor; tablodan 0,787, 0,526 ve 1,111 çıkıyor.
- Dingil yükü hesabı var. EN 12195-1'e göre bağlama hesabı ve yazdırılabilir sertifika ise ileride eklenecekler listesinde: "European cargo-securing compliance under EN 12195-1".

## Karşılaştırırken dikkat

- **Süre ve makine farklı.** 2012 yöntemleri kendi döneminin bilgisayarlarında çalıştı. Ramos tezi de farklı donanım ve yazılım yüzünden sürelerin doğrudan karşılaştırılamayacağını belirtiyor.
- **Süre tanımı da aynı değil.** Fanslau ve Bortfeldt işlemci süresi veriyor. BRKGA altı çekirdekli makinede paralel çalışıyor. Liu 2025, BSG-VCS için çekirdek sayısını yazmıyor. Ramos'un BSG-CLP ve ID-GLTS için yazdığı 500 ve 150 saniye ortalama değil sınır olabilir.
- **Uzun süre az kazandırıyor.** BSG-VCS tam destekte en çok 500 saniyeyle BR1'de %94,74, BR2'de %95,38 (MDPI 2019); 3600 saniyeyle %94,81 ve %95,57 (Liu 2025). Makineler farklı.
- **BR0 bazı ortalamalara karışmış.** Fanslau ve Bortfeldt Table 3'teki 91,8 ve 93,6 BR0'ı içeriyor; BR1–15 ortalamaları aynı raporun Table 4'ünde 91,9 ve 93,9.

### Kaynaklar arası çelişkiler

| Konu | Kaynaklar ne diyor | Hangisi alındı |
|---|---|---|
| Hibrit GA (2001) ve paralel GA (2002) destekli mi? | Parreño raporu: tam destek aranmıyor. Fanslau ve Bortfeldt, BRKGA ve Ramos: tam destek var. Yazarların 2003 makalesi hibrit GA için de "full support" diyor. | Tam destek. |
| GA (1997), BR1–7 | Yazarların 2003 makalesi: 85,80 … 87,68, tam destekle. Parreño: 86,77 … 88,36. Ramos bu yayın için %70 destek yazıyor. | Tam destek tablosunda yazarların değerleri var. Parreño'nun serisi "belirsiz". |
| Tabu (1998), BR1–7 | De Araújo ve Armentano: 92,41 … 88,18. Parreño: 92,63 … 88,63. | Tam destek tablosunda ilki var. Parreño'nun serisi "belirsiz". Özgün makale ücretli. |
| Eley (2002) | Mack ve ark., değerleri Eley'den alarak: 88,05 … 88,36. De Araújo ve Ramos aynısını yazıyor. Parreño ve BRKGA: yaklaşık değerler. | Eley'den alınan değerler. |
| Terno ve ark. (2000) destekli mi? | Fanslau ve Bortfeldt ve BRKGA: tam destek. Ramos Table A.2: kısmi destek. | Tam destek olarak bırakıldı; özgün makale bulunamadı. |
| Bischoff (2006), BR1–7 | Parreño, BRKGA ve Ramos: ortalama 90,55. De Araújo ve Armentano: 91,02. | 90,55. İkinci seri `other_series` alanında. |
| Bischoff ve Ratcliff (1995), BR1–7 | Parreño: ortalama 83,38. Diğer dört makale: 83,45. | Parreño, çünkü BR8–15 yalnız onda var. İkinci seri `other_series` alanında. |
| VNS, BR1–7 ortalaması | Parreño raporu 94,34; BRKGA makalesi 94,53. | 94,53. Raporun kendi set değerlerinin ortalaması bu. |
| ID-GLTS tam destek, BR11 | Ramos Table 2.5: 90,54; Table 6.4: 90,64. | 90,64. Basılan ortalama 90,56 bununla tutuyor. |
| BSG-CLP ve ID-GLTS süresi | Ramos Table 6.5: desteksiz 500 s, tam destekle 150 s, "average" diye. MDPI 2019: ID-GLTS için en çok 500 s. | Ramos'un değerleri yazıldı; ortalama mı sınır mı belirsiz. |
| Paralel GA (2002) makinesi | Parreño: 5 adet 400 MHz Pentium. Fanslau ve Bortfeldt: 4 adet. | Parreño'nun değeri; fark notta. |

### Kullanılmaması gereken tablolar

- [Soft Computing 2026](https://link.springer.com/article/10.1007/s00500-026-11587-2), Table 3: BSG sütununda BR3–BR13 yanlış. ID-GLTS, BRKGA ve CLA-SS(S) sütunlarında BR8 satırı BR9 değerini tekrarlıyor; tek tek başka hatalar da var. Kendi yöntemi de %75 destek kuralıyla ölçülmüş ama tam destekli sonuçlarla yan yana konmuş.
- [IJCIS 2026](https://link.springer.com/article/10.1007/s44196-026-01471-0), Table 6: "MP_BRKGA" sütunu aslında CLA-SS(S) tam destek değerleri ve BR7'si yanlış. "BLH" sütununun BR1–7 ortalaması 94,03 yazılmış; doğrusu 94,63.
- [MLTrS 2020](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795), Table 1 ve 2: "GRASP[23]" satırı Moura ve Oliveira'ya ait değil. BR1–7 değerleri PTSA (2003), BR8–15 değerleri paralel GA (2002) sonuçları.
- [Parreño TR 03-07](https://www.uv.es/sestio/TechRep/tr03-07.pdf), s. 18–19: Bortfeldt ve Gehring yöntemlerinin destek sınıflaması güvenilir değil.
- [Parreño TR 04-07](https://www.uv.es/sestio/TechRep/tr04-07.pdf), Table 5: BR1–7 ortalaması 94,34 yanlış toplanmış; doğrusu 94,53.
- [Fanslau ve Bortfeldt](https://www.fernuni-hagen.de/wirtschaftswissenschaft/forschung/download/beitraege/db426.pdf), Table 3: Alt satırdaki ortalamalar BR0'ı da içeriyor.
- [De Araújo ve Armentano 2007](https://www.scielo.br/j/pope/a/GWkgqXrxb5jCbwCdTdRL6zz/?lang=en&format=pdf), Table 7: MO (Moura) ortalaması 89,07 yazılmış, doğrusu 89,73. CM ortalaması 88,34 yazılmış, doğrusu 86,91.

## Bulunamayanlar

- **Ücretli özgün makaleler:** Araya ve Riff 2014, Araya, Guerrero ve Nuñez 2017, Zhu ve Lim 2012, Zhang, Peng ve Leung 2012, Zhu, Oon, Lim ve Weng 2012 (G2LA), Zhu, Huang ve Lim 2012, Bortfeldt ve Gehring 1998, Kurpel ve ark. 2020 (dergi sürümü). Değerleri başka yayınlardan alındı. İlk dört yöntemin özgün ölçümündeki makineler bilinmiyor.
- **Bulunamayan özgün makaleler:** Zhang, Peng ve Zhang 2012 (MLHS), Zhang ve ark. 2009 (HSA), Terno ve ark. 2000.
- **Lim, Ma, Qiu ve Zhu 2013 (dingil yükü):** Tam metin ücretli. Özet yalnız "Experiments are conducted using data generated from real cases" diyor; BR1–15 ortalaması bulunamadı.
- **Karşılaştırmalı derleme (Zhao ve ark. 2016) ve Zhao'nun doktora tezi:** Üniversite deposu erişim vermedi (401 ve 403), başka yoldan alınmadı.
- **Hajlaoui, Jaoua ve Layeb 2023 (derin öğrenme) ve Akarsu ve Küçükdeniz 2026 (tabu + Q-öğrenme):** Ücretli. İkincisinin özeti yöntemin ikinci en iyi ortalamaya ulaştığını söylüyor. Aynı yazarların 2024 tarihli açık makalesi tabloda.
- **[Tian ve ark. 2023](https://doi.org/10.1007/s10479-023-05542-9), Annals of Operations Research:** Ücretli. Özeti, bilinen 1500 tek konteyner problemi için "highly competitive with state-of-the-art methods" diyor, sayı vermiyor.
- **BSG-VCS'yi geçen daha yeni hakemli bir BR1–15 sonucu bulunamadı.** Bu, olmadığını kanıtlamaz.
- **IMM için 2018'den sonra 688'in altında bir toplam bulunamadı.**
- **BR11–BR15'in resmî kopyası:** OR-Library'de yok. Üç ayrı depo aynı veriyi veriyor.

## Doğrulanmamış

- BR setlerini üreten programın rastgele sayı formülü. Hafızadan denendi, 34 üreteçle de ilk problem yeniden üretilemedi.
- "İkincil" satırların özgün makaleleri. Değerler başka makalelerin tablolarından. Moura ve Oliveira'nın makalesi okundu, ama set değerleri orada yalnız grafikte.
- Ramos ve ark. 2016 ile VNS dergi sürümlerindeki tabloların okunan tez ve teknik raporla aynı olduğu.
- BSG-CLP ve ID-GLTS için yazılan 500 ve 150 saniyenin ortalama mı sınır mı olduğu.
- MLTrS süre formülünün birimi; saniye varsayıldı.
- GA (1997) ve Tabu (1998) için Parreño'nun bastığı serilerin destek türü; Terno ve ark. (2000) sonucunun destek türü.
- Bischoff (2006) için basılan iki serinin neden farklı olduğu.
- G2LA, HBS, Lim 2003 ve Tabu 1998 sonuçlarında yön kuralının uygulandığı.
- TSE 2025 yönteminin BR testinde tam destek uygulayıp uygulamadığı.
- Hybrid TS (2011) set değerleri. Ramos bunları grafikten okuduğunu yazıyor.
- Kurpel ve ark. dergi sürümündeki tabloların okunan ön baskıyla aynı olduğu.
- Vega 3D'nin bütün sonuçları.

## Kaynaklar ve kısa alıntılar

| Kaynak | Alıntı |
|---|---|
| [Liu, Smith-Miles, Wauters, Costa 2025](https://lirias.kuleuven.be/retrieve/eac257a3-7bff-47c0-8ab5-557899d88eca), C&OR 182:107111 | "the heuristic was allocated 3600 s for each instance"; BSG-VCS için "the current state-of-the-art among non-exact methods"; toplam kutu hacmi için "typically around 99.5% of the volume of the container" |
| [Ramos, doktora tezi, Porto 2015](https://repositorio-aberto.up.pt/handle/10216/79464) | "On average the total volume of the boxes to be packed represents 99.46% of the container volume."; yayınların yön ve destek kuralları: Table A.2, s. 163–164 |
| [IOP Conf. Ser. 392:062149, 2018](https://iopscience.iop.org/article/10.1088/1757-899X/392/6/062149/pdf) | "BR0 only contains one kind of box"; "Approach L-TRS considers constraints C1, C2&C3" |
| [Fanslau, Bortfeldt, Diskussionsbeitrag 426, 2008](https://www.fernuni-hagen.de/wirtschaftswissenschaft/forschung/download/beitraege/db426.pdf) | Tam desteğin bedeli için: "about 2% points volume utilization" |
| [Gonçalves, Resende, ön baskı 2010](https://mauricio.resende.info/doc/brkga-pack3d.pdf) | Table 4, 5 ve 6 |
| [Parreño ve ark. TR 03-07](https://www.uv.es/sestio/TechRep/tr03-07.pdf) ve [TR 04-07](https://www.uv.es/sestio/TechRep/tr04-07.pdf) | "In the final solution every box is supported totally or partially by other boxes" |
| [Liu ve ark. 2020 (MLTrS)](https://www.aas.net.cn/cn/article/doi/10.16383/j.aas.c180795) | Table 1 ve 2 |
| [Saraiva ve ark. 2019, MDPI Algorithms 12(4):67](https://www.mdpi.com/1999-4893/12/4/67) | "To the best of our knowledge, BSG-VCS has reported the best results to date." |
| [Bortfeldt, Gehring, Mack 2003, Parallel Computing 29:641–662](https://scispace.com/pdf/a-parallel-tabu-search-algorithm-for-solving-the-container-2aiqn7yem9.pdf) | "For the latter two methods, the support of the boxes is always set to minSupport = 55%"; "are based on full support of the stowed boxes" |
| [Mack, Bortfeldt, Gehring 2004, ITOR 11:511–533](https://scispace.com/pdf/a-parallel-hybrid-local-search-algorithm-for-the-container-3ehf4ok3ku.pdf) | "include an orientation constraint, and the minimum stability coefficient minSupport is set to 55%"; "The detailed test case results reported for the method from Eley were provided by the author" |
| [Moura, Oliveira 2005](https://scispace.com/pdf/a-grasp-approach-to-the-container-loading-problem-3z0auvh5iz.pdf) | "the algorithm guaranties that all boxes are fully supported" |
| [De Araújo, Armentano 2007, Pesquisa Operacional 27(2):311–331](https://www.scielo.br/j/pope/a/GWkgqXrxb5jCbwCdTdRL6zz/?lang=en&format=pdf) | "all loaded boxes are fully supported by the container floor or one or more the boxes" |
| [Akarsu, Küçükdeniz 2024, Romaya Journal 4(2):184–194](https://dergipark.org.tr/en/download/article-file/4725294) | "Boxes must be fully supported and cannot be suspended in mid-air"; "Some boxes have restricted orientation options" |
| [Liu 2008, doktora tezi, özet](https://researchportal.beds.ac.uk/p/en/studenttheses/novel-approaches-to-container-loading-from-heuristics-to-hybrid-t-3) | "all loaded boxes with one hundred per cent support from below" |
| [Huang, He 2009, EJOR 196, özet](https://ideas.repec.org/a/eee/ejores/v196y2009i1p93-101.html) | "For the 47 without-orientation-constraint instances from the OR-Library" |
| [Soft Computing 2026](https://link.springer.com/article/10.1007/s00500-026-11587-2) | "each box placed on other items has at least 75% of its base area supported" |
| [IJCIS 2026](https://link.springer.com/article/10.1007/s44196-026-01471-0) | "the current model does not explicitly take into account certain operational constraints that may arise in practice, such as load-bearing capacity, stacking capacity, item instability requirements, orientation constraints, and center of mass considerations" |
| [Zhang ve ark. 2025, TSE 8:tdaf078](https://doi.org/10.1093/tse/tdaf078) | "Unb. denotes the number of instances not satisfying the centre of gravity balance constraints"; "Since standard benchmarks do not consider stacking constraints and corner-casting constraints, these two constraints are also excluded during testing of the proposed algorithm" |
| [Vega 3D raporu, 14 Aralık 2026](https://zenodo.org/records/25198749) | "Vega 3D achieves 92.147% mean volume utilization (94.28% on BR1–7; 90.28% on strongly heterogeneous BR8–15) in 284.3 ms average time per container" |
| [Kurpel ve ark., CIRRELT-2018-26](https://www.cirrelt.ca/documentstravail/cirrelt-2018-26.pdf) | "the sum of containers needed to pack the boxes is 688, three fewer than the approach of Zhu et al."; "we prove optimality for 43 instances" |
| [Takahara 2008, IntechOpen](https://www.intechopen.com/chapters/5857) | Table 1; γ = 50 için: "This is a percentage of the bottom face area of the loading box that isn't supported with other boxes that are below" |
| [PackLib², IMM sayfası](https://www.ibr.cs.tu-bs.de/alg/packlib/article/imm-ipbha-89.shtml) | Eley 2002 için 716 ve 725 |
| [Lim ve ark. 2013, özet sayfası](https://ideas.repec.org/a/eee/proeco/v144y2013i1p358-369.html) | "Experiments are conducted using data generated from real cases" |
| [OR-Library lisans sayfası](https://people.brunel.ac.uk/~mastjjb/jeb/orlib/legal.html) | "All of the material available from OR-Library is freely available for use." |

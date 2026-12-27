# Reading lists, mails and forms

What people paste or open is a sheet, rows out of one, a mail, a chat, a form or a table that lost its columns in a PDF. `web/src/io/` turns all of that into a `Grid`, the grid into goods, and says beside every row what it had to guess. The user always sees the goods before they are loaded.

## From the text to the goods

| File | What it does |
|---|---|
| `csv.ts` | Finds the separator, puts cells that stand under each other into columns, and says whether a paste is a list at all (`tabular`). It is part of the opening page: keep it small |
| `xlsx.ts` | Excel, OpenDocument and copied HTML; hands plain text on to `judge` |
| `forms.ts` | "Question: answer", one form after the other |
| `words.ts` | Gives every word one letter: number, times, unit, package, each, sum, "not", nothing. Dates, prices, telephones, towns, number plates and floors are taken out here |
| `phrases.ts` | Patterns over those letters: sizes, weights, counts, names |
| `goods.ts` | Hands the phrases to goods, one after the other, and keeps the cheapest ways (a beam search). Every rule is a price, not a yes or no. At most 240 ways are kept, fewer in long texts, and those that cost 4 more than the cheapest are dropped unless fewer than 24 are left: a way that needs a size may get it only at the end |
| `rows.ts` | Tables by the place of their cells, with or without a heading |
| `prose.ts` | Sentences with rows of a table between them, as a grid with finished columns (`Grid.known`) |
| `detect.ts` | What the columns of a grid mean (`understand`), and goods with notes from its rows (`gather`). Headings give every column a price for each meaning, the cells below multiply it, and the best set of meanings wins |
| `lists.ts` | Several lists in one grid: shipments one below or beside the other, and rows that hold two packages with a size each (`twice`) |
| `blocks.ts` | A table that was read alone as rows for the sentences around it, and how many figures of a table say nothing about its goods |
| `judge.ts` | Reads a text in each of these ways, weighs what each leaves unexplained, and takes the best. A text with a table and sentences, two tables or a form below a list is cut at blank lines, at headings and where the sign between the cells changes; every part is read by what reads it best (`parts`) |

The words of the notes stand in `ui/table/words.ts`.

## What must stay

* A weight beside a number of packages is that of one of them, unless none could be so heavy: then it is that of all. Either way the window says so (`eachGuess`, `totalGuess`).
* A total is divided among the pieces, never dropped and never loaded twice. A row that adds up others is no goods.
* Two weights in a row are held against each other before one of them counts (`balance` in `detect.ts`): what is in a carton weighs no more than the packed carton, a net sum beside a gross sum is no weight of one, and what one product weighs is not what the carton weighs.
* A row that holds the sums of the columns above it closes the list, with or without a word such as "Toplam" (`closes`).
* A column of numbers that are all different ("SVP260441", "HU 340017751", "K-04") means one package for each row. Whether the figure beside it counts packages or what lies in them is told by the sum below the list, and without one the packages stay one each (`adds`).
* A cell that says what its weight is that of ("je 860 kg", "toplam 1.050 kg") is believed before the heading (`kiloIn`).
* A sheet that holds a message, one line in each row, is read as a message (`spoken`).
* What no goods could take is named in the window (`over`), and so are lines of a table that nobody could read. A figure that disappears without a word is the worst fault there is.
* A unit that was said once for all ("ölçüler mm") holds for sizes without a unit of their own, unless nobody loads such goods (`giveBack` in `prose.ts`).
* Sides in inches or feet are rounded up to whole millimetres.
* What does not come along is not loaded, and the window names it with the reason `gone`: "iptal", "nicht dabei", "bu yükte yok", a cross under "İptal", "sabunu çıkarın" below the list (`OFF`, `struck`, `recalled` in `detect.ts`, `GONE` in `phrases.ts`). Where only some of them are called off ("2 keson iptal", "Seife: 1 Palette storniert"), a message takes that many away; an opened sheet keeps all and the window says so (`over`). "İade" alone, "hazır değil" and "stokta yok" in a cell cancel nothing.
* Of what was ordered and what is delivered the second counts, and a row with nothing under "Geliefert" is `zero`. Rows that only count ("PALET SAYISI 6", "Anzahl Paletten") or carry a sum to the next page ("DEVREDEN", "brought forward") are no goods.
* One product in several packages is counted in packages (role `parts`: "Colli je Stück"), and a row that says only what else lies in the crate above is `part`.
* A size is handed down only to the same sort of package: a drum's size never goes to an IBC (`sortedAs`). What has no size then is asked for.
* "24,000 adet" is twenty-four where all figures of the column have three decimals and the comma stands before the decimals elsewhere; with a point it is twenty-four thousand, unless that would fill a hundred lorries (`milli`).
* Of a total the goods with a weight of their own are taken off first, and what is left goes to those without one. The window says both (`shared`). Gross and net side by side are two views of one total (`twin` in `goods.ts`). A tonnage in front of a name ("24 ton un, 50 kiloluk çuvallar, 24 palet") is that of these goods, whatever was said before (`lead`).
* A row of a table that has a name and a quantity but no size stays in the list and is asked for, among sentences as well (`unsized` in `blocks.ts`).
* A greeting that ends with a colon ("Yarın öğleden sonra:") is no question of a form: the first goods below it are not its answer (`fieldsOf` in `forms.ts`). Where a form stands below or above other text, the text is cut at its first and behind its last line (`borders`).
* "10 palete dizilir" is said of goods that have room on such a pallet. What is more than a quarter larger stands on the floor beside them (`lies` in `goods.ts`).
* Dots between fields ("9 kg .. 50 adet", "Pallet 1 to 4 ...... glazing panels") part them and end no sentence.
* What a machine holds or a tin contains is part of its name ("Çamaşır makinesi 9 kg, 50 adet, 65x65x90, 71 kg"), where another weight follows (`rated` in `phrases.ts`).
* A weight for a whole row without a quantity is not divided and not dropped: `rowWeight` says what it is.
* Every expression over the text, and every loop over its words, is bounded: a line may be 29,000 letters long and hold nothing but blanks. `test/table-judge.test.ts` keeps the patterns that once took minutes.

## Before and after a change

`npx vitest run test/table-` takes a minute and a half. `test/tables/messages.txt` holds 1,500 made-up texts with the goods a careful reader takes from them, `=!` before those that are not read right yet; `test/tables/pasted.txt` holds shorter ones that are compared to the letter. `test/table-mixed.test.ts` pastes two of the messages together that are read right alone, 400 pairs: both must be there, or the window has to say that something is missing. Those pairs found most of the faults that nobody would have noticed; when they are all mended, take another `seed`, not another rule. Of 598 pairs of messages of up to nine lines each 51 are read wrong and 13 of them without a word, mostly because the second message ends with a total that the reader takes for that of both; the window says then what it was divided among (`shared`).

`test/tables/made.ts` makes tables from numbers: plain lists, packing lists for export, lists with a letterhead, carton numbers and subtotals. `test/table-made.test.ts` opens 6,000 of them as workbooks and pastes 300 as text. Of 4,000 of each kind the reader before 26 December 2026 had 3,287, 3,436 and 3,935 right; now all are but ten, where one "Brüt" fits a pallet as well as the whole line, and the window says so there. These tables found what no message had shown: a net sum taken for the weight of one carton, "H/cm" and "B | En" not known, inches that got lost. They are the work of one program, so the numbers speak of kinds of tables and not of firms.

`test/tables/workbooks.json` holds 480 whole sheets with letterhead, notes, merged cells and closing rows, one in each line, with the goods that both the writer and somebody else took from them. All are read right now, because all of them were used to mend the reader. They found what the program that makes tables does not think of: headings with a slip of the pen, sizes in a legend below the list, "je" and "zus." inside the cells, sums without a word, pallets with a number instead of a quantity. `test/table-workbooks.test.ts` opens all of them and pastes all of them, for a rule made for messages may spoil a pasted sheet; it also has a small sheet for each of these.

`test/tables/looks.txt` holds small sheets and messages that were once read wrong without a word, each with a line that says what it is about, the goods, and every note of the window beside them. `test/table-looks.test.ts` opens the sheets and pastes them as well. A fault that somebody finds goes in there first.

Add the words of real lists to the vocabulary freely. Be slow with new rules: those made for one set of texts hardly raised the share of the next set nobody had seen (183, then 179 of 240).

## How good it is

Texts read once, before anybody had looked at them or mended anything for them, 240 each time. All were made up by language models told to write like shippers, forwarders and warehouses; none came from a firm:

| | right before 26 December 2026 | right since | wrong without any note |
|---|---|---|---|
| Whole mails, chats and lists | 103 | 183 | 40 → 12 |
| The same, other writers | 102 | 179 | 43 → 13 |
| Short patterns: headings, forms, phrases | 131 | 215 | 58 → 3 |
| Whole Excel sheets | 172 | 186 | 5 → 5 |
| The same, other writers and trades, after mending with the first 240 | 169 | 197 | 3 → 0 |

So about one message in four and one sheet in five still needs a correction in the window. Do not promise more than that, and do not take the share of `messages.txt` or `workbooks.json` for the answer: those were used to mend the reader. After the second 240 sheets it was mended once more, and nobody has measured since.

## Left on purpose

Messages without a load (offers, price lists, stock counts, claims), quoted mails that change what an older one said, dictated text without punctuation, dialogues, "same as last week but five instead of four", sets of two units, bundles of rods. The window then asks for what is missing instead of guessing.

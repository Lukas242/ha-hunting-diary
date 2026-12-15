# Lovecký deník pro Home Assistant

Osobní evidence plomb a úlovků pro myslivce. Běží jako aplikace (dříve doplněk) Home Assistantu na vlastním zařízení, data zůstávají doma.

- sklad plomb: příjem jedné plomby, rozsahu i seznamu čísel, stavy volná / použitá / zrušená
- úlovky s fotkou; místo se převezme z polohy ve fotce a jde upravit v mapě
- věkové kategorie podle vyhlášky č. 553/2004 Sb., pohlaví, hmotnost vyvrženého kusu, druh lovu, využití
- filtry a vyhledávání v celé historii, přehledy podle mysliveckých let
- mapa úlovků na letecké mapě ČÚZK s hranicemi honiteb ÚHÚL
- u divočáka objednávka SVS (vzor č. 7) v PDF přesně podle formuláře, včetně podpisu
- import z excelového exportu eMyslivosti, export do Excelu

## Instalace

1. V Home Assistantu otevřete **Nastavení › Aplikace › Instalovat aplikaci**.
2. Vpravo nahoře v nabídce (⋮) zvolte **Repozitáře** a přidejte adresu `https://github.com/Lukas242/ha-hunting-diary`.
3. V seznamu najděte **Lovecký deník**, dejte **Instalovat**, pak **Spustit** a zapněte **Zobrazit v postranním panelu**.

## První spuštění

1. **Nastavení** v aplikaci: vyplňte údaje spolku a honitby (číslo honitby, KÚ) a své jméno.
2. Nahrajte **prázdný formulář SVS** (vzor č. 7, uložený z Wordu jako PDF) a **obrázek podpisu**.
3. Volitelně **importujte** úlovky z eMyslivosti (Úlovky › Detailní přehled › XLS).

Fotky, formulář ani podpis nejsou v tomto repozitáři – nahrávají se jen do aplikace na vašem zařízení a zálohují se se zálohami Home Assistantu.

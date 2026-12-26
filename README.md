# Foreskin games

Závod ve skákání v pytli do prohlížeče pro 2 až 8 kámošů. Pytel je nařasený, vrásčitý a vypadá jako velká předkožka, odtud název.

**Hrát:** https://minerisko.github.io/foreskin-games/

## Jak se skáče

- **Podrž a pusť** mezerník, myš nebo prst. Čím déle držíš, tím dál skočíš.
- **Nepřetáhni to.** Kdo drží déle než asi vteřinu, převrátí se.
- **Chyť rytmus.** Stiskni přesně při dopadu, každý další skok je pak o kousek rychlejší.
- **Skoč soupeři na hlavu.** Odrazíš se a on si na chvíli lehne.
- Pozor na díry, ploty, bahno a ježky. Muchomůrka tě vystřelí dopředu.

Body za pořadí: 10, 8, 6, 5, 4, 3, 2, 1. Sčítají se, dokud lobby běží.

## Jak hrát s kámoši

Jeden hráč založí lobby a pošle odkaz nebo čtyřpísmenný kód. Vybere délku trati, případně přidá boty, a odstartuje. Trať je v každém závodě jiná, ale pro všechny stejná.

Hra spojuje prohlížeče přímo mezi sebou (WebRTC) a běží u toho, kdo lobby založil, proto musí nechat okno otevřené. Hráči se najdou přes veřejný server [PeerJS](https://peerjs.com). Některé školní a firemní sítě přímé spojení blokují.

## Spuštění

Celá hra je v jediném souboru `index.html`. Zapni GitHub Pages: Settings → Pages → Deploy from a branch → `main`, složka `/ (root)`.

## Úpravy

```
cd src
npm ci
npm test
npm run build
```

`index.html` vzniká příkazem `npm run build`, needituj ho ručně. Trať, síla skoku a boti jsou v `src/logic.js`, kreslení v `src/draw.js`, body v `src/room.js`.

## Použité zdroje

Knihovna PeerJS (MIT). Písma Titan One a Baloo 2 (SIL OFL 1.1).

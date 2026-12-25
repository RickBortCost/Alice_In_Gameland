# Alice in Gameland

Web app per gestire la propria collezione di giochi da tavolo, anche da telefono (installabile, utilizzabile offline). Interfaccia nello stile di [KitchenBort](https://github.com/RickBortCost/KitchenBort).

- **Aggiungi**: si scrive il titolo, anche in italiano; copertina, giocatori, età, durata, difficoltà e voto si compilano da soli. Tutto si può correggere o scrivere a mano.
- **Copertine**: trovate in automatico, oppure una propria foto.
- **Preferiti**: la stella nell'elenco principale li raccoglie in una sezione dedicata.
- **Filtri**: numero di giocatori, età, difficoltà (cinque livelli). I giochi senza il dato richiesto non compaiono e vengono contati.
- **Archivio**: giochi, foto e preferiti restano nel browser (IndexedDB). «Salva tutto in un file» crea una copia completa, copertine comprese, da ripristinare su qualsiasi dispositivo.
- **Animazioni**: si spengono in Archivio e rispettano «Riduci movimento».

## Dati

`site/catalog.json` contiene i 10.000 giochi più votati su BoardGameGeek, da un [dataset del 2025](https://huggingface.co/datasets/mmpa/board_game_analysis), con i nomi italiani di Wikidata. Non si aggiorna da solo: si rigenera con `scripts/build-catalog.py`. BoardGameGeek non permette richieste dirette dal browser e le sue API richiedono una registrazione. I titoli assenti si cercano su Wikipedia e Wikidata, dove la difficoltà di solito manca.

Le copertine appartengono ai rispettivi editori. [wsrv.nl](https://wsrv.nl) le riduce prima del salvataggio e riceve solo l'indirizzo dell'immagine.

## Pubblicazione

A ogni push su `main` il workflow `pages.yml` esegue i test e pubblica `site/` sul branch `gh-pages`. Una sola volta: **Settings → Pages → Deploy from a branch → `gh-pages` / root**. Indirizzo: https://rickbortcost.github.io/Alice_In_Gameland/

## Sviluppo

```bash
npm ci
npm run serve   # http://localhost:8000
npm test
```

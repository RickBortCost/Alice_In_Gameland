# Alice in Gameland

Web app per gestire la propria collezione di giochi da tavolo, anche da telefono (installabile, utilizzabile offline). Interfaccia nello stile di [KitchenBort](https://github.com/RickBortCost/KitchenBort).

- **Aggiungi**: si scrive il titolo, anche in italiano; copertina, giocatori, età, durata, difficoltà e voto si compilano da soli. Tutto si può correggere o scrivere a mano.
- **Copertine**: trovate in automatico, oppure una propria foto.
- **Espansioni**: ogni gioco è una cartella e le sue espansioni sono le sottocartelle, ognuna con voto, copertina, preferito e dati propri. Si aggiungono dalla scheda del gioco o dalla ricerca. Un filtro trova il gioco anche quando corrisponde solo con un'espansione.
- **Cosa giochiamo?**: si indicano giocatori, età, tempo e difficoltà e l'app pesca un gioco adatto tra quelli in casa.
- **Desideri**: lista separata dalla collezione; quando un gioco arriva si sposta con un tocco.
- **Prestiti**: a chi e da quando, con filtro «In prestito».
- **Partite**: data, giocatori, vincitori e voto personale, distinto da quello di BoardGameGeek.
- **Preferiti**: la stella nell'elenco principale li raccoglie in una sezione dedicata.
- **Filtri**: numero di giocatori, età, durata, difficoltà (cinque livelli). I giochi senza il dato richiesto non compaiono e vengono contati.
- **Archivio**: giochi, foto e preferiti restano nel browser (IndexedDB). «Salva tutto in un file» crea una copia completa, copertine comprese, da ripristinare su qualsiasi dispositivo. Un promemoria compare quando la copia manca o è vecchia di 30 giorni.
- **Opzioni**: colori della pagina (tavolozze pronte oppure principale, secondario e sfondo a scelta, corretti in automatico se illeggibili) e tema chiaro o scuro.
- **Animazioni**: si spengono in Opzioni e rispettano «Riduci movimento».

## Dati

`site/catalog.json` contiene i 10.000 giochi più votati su BoardGameGeek, da un [dataset del 2025](https://huggingface.co/datasets/mmpa/board_game_analysis), con i nomi italiani di Wikidata. `site/catalog-more.json` ne aggiunge altri 34.000, caricati quando si apre «Aggiungi»: per metà circa sono titoli meno noti con solo anno, voto e miniatura. Non si aggiorna da solo: si rigenera con `scripts/build-catalog.py`. BoardGameGeek non permette richieste dirette dal browser e le sue API richiedono una registrazione. I titoli assenti si cercano su Wikipedia e Wikidata, dove la difficoltà di solito manca.

`site/expansions.json` contiene 17.000 espansioni con voto, anno e miniatura, da [questo dataset, usato anche per i titoli meno noti del catalogo](https://www.kaggle.com/datasets/bwandowando/boardgamegeek-board-games-reviews-jan-2025) (CC BY-NC-SA 4.0: solo uso non commerciale, stessa licenza per i file derivati). La difficoltà delle espansioni non è disponibile e si inserisce a mano. Si rigenera con `scripts/build-expansions.py`.

Le copertine appartengono ai rispettivi editori. [wsrv.nl](https://wsrv.nl) le riduce prima del salvataggio e riceve solo l'indirizzo dell'immagine.

## Pubblicazione

A ogni push su `main` il workflow `pages.yml` esegue i test, pubblica `site/` sul branch `gh-pages` e, se la versione in `package.json` è nuova, crea la release. Una sola volta, in **Settings → Pages**: «Deploy from a branch» → `gh-pages` / root, oppure «GitHub Actions». Indirizzo: https://rickbortcost.github.io/Alice_In_Gameland/

## Sviluppo

```bash
npm ci
npm run serve   # http://localhost:8000
npm test
```

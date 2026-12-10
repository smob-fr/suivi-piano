// Suivi Piano — écran Accueil : semaines passées à traiter · semaine en cours · chiffres du mois

const NB_SEMAINES_PASSEES = 4;

// État ouvert / fermé des toggles, conservé tant que l'appli reste ouverte
// (pour ne pas tout refermer après la validation d'un cours). Clé : "sem:AAAA-MM-JJ" ou "jour:AAAA-MM-JJ".
const etatPlis = new Map();

import { el, fmtEUR, LIEUX, sortBy } from "../util.js";
import { screen } from "../ui.js";
import { seances as seancesDB, eleves as elevesDB } from "../db.js";
import { libelleEleve, badgeStatut, participantsTexte } from "../model.js";
import { today, addDays, libelleJour, finHeure, lundiDeLaSemaine, parseYmd } from "../planning.js";
import { navigate, render } from "../router.js";
import { ouvrirQuickValider } from "../quickValider.js";
import { ouvrirNouvelleSeance } from "../nouvelleSeancePopin.js";

export async function accueilScreen() {
  const [seances, elevesAll] = await Promise.all([seancesDB.all(), elevesDB.all()]);
  const eleveById = new Map(elevesAll.map((e) => [e.id, e]));
  const j = today();
  const moisCourant = j.slice(0, 7);
  const debutDeMois = Number(j.slice(8, 10)) <= 7;


  const rafraichir = () => render();
  const ligneSeance = (s) =>
    el("button.seance", { class: `seance--${s.statut}`, onclick: () => ouvrirQuickValider(s.id, rafraichir) }, [
      el("span.seance__time", `${s.heure}–${finHeure(s.heure, s.dureeMin)}`),
      el("span.seance__body", [
        el("span.seance__title", [libelleEleve(eleveById.get(s.eleveId) || {}), badgeStatut(s.statut)]),
        el("span.seance__sub", [participantsTexte(eleveById.get(s.eleveId)), LIEUX[s.lieu], s.montant != null && s.montant !== 0 ? fmtEUR(s.montant) : null].filter(Boolean).join(" · ")),
      ]),
    ]);

  /* ---------- Zone 1 : semaines passées à traiter (4 dernières) ---------- */
  const lundi = lundiDeLaSemaine(j);
  const estASaisir = (s) => s.statut === "prevue" && s.date < j;
  const estAReprogrammer = (s) =>
    s.statut === "annulee" && !s.rattrapageIgnore && !seances.some((x) => x.rattrapageDe === s.id);
  const lignesDatees = (list) =>
    sortBy(list, (s) => s.date + s.heure).map((s) =>
      el("div.j-line", [el("span.j-mini", libelleJour(s.date, true)), ligneSeance(s)]));

  const semaines = [];
  for (let k = 1; k <= NB_SEMAINES_PASSEES; k++) {
    const debut = addDays(lundi, -7 * k);
    const fin = addDays(debut, 6);
    const dans = seances.filter((s) => s.date >= debut && s.date <= fin);
    const saisir = dans.filter(estASaisir);
    const repro = dans.filter(estAReprogrammer);
    if (!saisir.length && !repro.length) continue;
    const corps = [];
    if (saisir.length) corps.push(el("h4.bloc-titre", "À saisir"), ...lignesDatees(saisir));
    if (repro.length) corps.push(el("h4.bloc-titre", "Annulés à reprogrammer"), ...lignesDatees(repro));
    semaines.push(toggle({
      cle: `sem:${debut}`,
      ouvertParDefaut: k === 1,
      classe: "pli--semaine",
      titre: k === 1 ? "Semaine dernière" : `Semaine du ${fmtCourt(debut)}`,
      sousTitre: `du ${fmtCourt(debut)} au ${fmtCourt(fin)}`,
      pastilles: [pastilleSaisir(saisir.length), pastilleRepro(repro.length)],
      corps,
    }));
  }
  const nbPasse = semaines.length
    ? seances.filter((s) => s.date >= addDays(lundi, -7 * NB_SEMAINES_PASSEES) && s.date < lundi && (estASaisir(s) || estAReprogrammer(s))).length
    : 0;
  const zonePassees = el("section.zone.zone--todo.zone--plis", { class: nbPasse ? "" : "zone--todo-vide" }, [
    el("div.zone__entete", [
      el("h4.zone__titre", "Semaines passées · à traiter"),
      el("span.zone__compte", nbPasse ? `${nbPasse} cours` : ""),
    ]),
    semaines.length ? el("div.plis", semaines) : el("p.jour__vide", "Rien à traiter sur les 4 dernières semaines."),
  ]);

  const bandeauSynthese = debutDeMois
    ? el("button.bandeau-synthese", { onclick: () => navigate("/synthese") }, [
        el("span", "🧾"),
        el("span.bandeau-synthese__txt", "Faire la synthèse du mois dernier"),
        el("span.bandeau-synthese__chev", "›"),
      ])
    : null;

  /* ---------- Zone 2 : la semaine en cours, jour par jour ---------- */
  const dimanche = addDays(lundi, 6);
  const nbSemaine = seances.filter((s) => s.date >= lundi && s.date <= dimanche).length;
  const jours = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(lundi, i);
    const list = sortBy(seances.filter((s) => s.date === d), (s) => s.heure);
    const saisir = list.filter(estASaisir).length;
    const repro = list.filter(estAReprogrammer).length;
    const nom = cap(libelleJourSansMois(d));
    jours.push(toggle({
      cle: `jour:${d}`,
      ouvertParDefaut: d === j,
      classe: d === j ? "pli--jour pli--today" : d < j ? "pli--jour pli--passe" : "pli--jour",
      titre: d === j ? `Aujourd'hui · ${libelleJourSansMois(d)}` : nom,
      pastilles: [
        pastilleSaisir(saisir),
        pastilleRepro(repro),
        el("span.pastille.pastille--n", list.length ? `${list.length} cours` : "aucun cours"),
      ],
      corps: list.length ? list.map(ligneSeance) : [el("p.jour__vide", "aucune séance")],
    }));
  }
  const agenda = el("section.zone.zone--agenda.zone--plis", [
    el("div.zone__entete", [
      el("h4.zone__titre", `Cette semaine · ${fmtPlage(lundi, dimanche)}`),
      el("span.zone__compte", `${nbSemaine} cours`),
    ]),
    el("div.plis", jours),
  ]);

  /* ---------- Zone 3 : Chiffres du mois ---------- */
  const effMois = seances.filter((s) => s.statut === "effectuee" && s.date.slice(0, 7) === moisCourant);
  const montantMois = effMois.reduce((n, s) => n + (Number(s.montant) || 0), 0);
  const resteAFacturer = effMois.filter((s) => !s.facturee).reduce((n, s) => n + (Number(s.montant) || 0), 0);
  const chiffres = el("section.zone.zone--stats", [
    el("h4.zone__titre", "Ce mois-ci"),
    el("div.chiffres", [
      stat(`${effMois.length}`, "cours"),
      stat(fmtEUR(montantMois), "encaissable"),
      stat(fmtEUR(resteAFacturer), "à facturer"),
    ]),
  ]);

  const fab = el("button.fab", { title: "Nouvelle séance ponctuelle", onclick: () => ouvrirNouvelleSeance(rafraichir) }, "+");

  return screen(cap(libelleJour(j)), { children: [bandeauSynthese, zonePassees, agenda, chiffres, fab].filter(Boolean) });
}

function stat(valeur, label) {
  return el("div.stat", [el("div.stat__val", valeur), el("div.stat__lbl", label)]);
}

/** Section repliable (toggle) : en-tête cliquable avec pastilles, corps masqué si fermé. */
function toggle({ cle, ouvertParDefaut, classe, titre, sousTitre, pastilles = [], corps }) {
  let ouvert = etatPlis.has(cle) ? etatPlis.get(cle) : ouvertParDefaut;
  const chev = el("span.pli__chev", ouvert ? "▾" : "▸");
  const body = el("div.pli__corps", corps);
  body.hidden = !ouvert;
  const bloc = el("div.pli", { class: `${classe}${ouvert ? " pli--ouvert" : ""}` }, [
    el("button.pli__tete", {
      type: "button",
      "aria-expanded": String(ouvert),
      onclick: (e) => {
        ouvert = !ouvert;
        etatPlis.set(cle, ouvert);
        body.hidden = !ouvert;
        chev.textContent = ouvert ? "▾" : "▸";
        bloc.classList.toggle("pli--ouvert", ouvert);
        e.currentTarget.setAttribute("aria-expanded", String(ouvert));
      },
    }, [
      chev,
      el("span.pli__titre", [titre, sousTitre ? el("small", sousTitre) : null].filter(Boolean)),
      ...pastilles.filter(Boolean),
    ]),
    body,
  ]);
  return bloc;
}

function pastilleSaisir(n) {
  return n ? el("span.pastille.pastille--saisir", `${n} à saisir`) : null;
}
function pastilleRepro(n) {
  return n ? el("span.pastille.pastille--repro", `${n} à reprog.`) : null;
}

const FMT_COURT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const FMT_JOUR_NUM = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric" });
function fmtCourt(d) {
  return FMT_COURT.format(parseYmd(d));
}
function libelleJourSansMois(d) {
  return FMT_JOUR_NUM.format(parseYmd(d));
}
function fmtPlage(a, b) {
  const [da, db] = [parseYmd(a), parseYmd(b)];
  return da.getMonth() === db.getMonth() ? `${da.getDate()} – ${fmtCourt(b)}` : `${fmtCourt(a)} – ${fmtCourt(b)}`;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

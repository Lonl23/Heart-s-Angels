/** Envois désactivés en démo soirée (aucun serveur). */
export async function envoyerInvitationEmail() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}
export async function demanderCodeEmail() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}
export async function envoyerMailBienvenue() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}
export async function envoyerMailBugHelpdesk() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}
export async function envoyerDocumentRencontre() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}
export async function envoyerRapportMedical() {
  return { ok: true, message: 'Simulation : rapport non envoyé (démo locale).' }
}
export async function envoyerRapportLogistique() {
  return { ok: true, message: 'Simulation : rapport logistique non envoyé (démo locale).' }
}
export async function envoyerRenouvellementAdhesion() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}
export async function demanderResetMotDePasse() {
  return { ok: false, error: 'Démo locale — envoi désactivé.' }
}

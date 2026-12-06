import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Btn, Pill, Modal, Empty, Loading } from '@/components/ui'
import FicheVolontaire from '@/modules/fiche/FicheVolontaire'
import { QUALIFS, lblRoleCompte, libelleRoleAsblPropre, libellesRolesAsblPropres, mentionChauffeur, personneEstMedicale, qualsImplicites, rolesAsblSpecifiques } from '@/modules/fiche/ficheSchema'
import { lignesCompetence, compterCompetences } from '@/modules/fiche/bilanFiche'
import { anneeCivile, estMembreEffectif, estBenevoleAnnee, appartenanceNormalisee, pillStatutMembre } from '@/modules/fiche/adhesionFiche'
import { CodeBox, FormInvit, Msg, genCode, BtnCopierLien, BtnEnvoyerInvitation } from '@/modules/admin/inviteUi'
import { telechargerContactsGoogle } from '@/modules/volontaires/exportContactsGoogle'

const TYPES_INVIT = [
  { v: 'volontaire_medical', l: 'Volontaire médical' },
  { v: 'volontaire_non_medical', l: 'Volontaire non médical' },
]

const _lblQual = v => (QUALIFS.find(q => q.v === v)?.l) || v
const _lblInvit = v => (TYPES_INVIT.find(r => r.v === v)?.l) || v
function rolesAsblTxt(u) {
  const rs = rolesAsblSpecifiques(u.fiche?.roles_asbl)
  if (!rs.length) return ''
  return rs.map(r => [libelleRoleAsblPropre(r), r].join(' ')).join(' ')
}
function qualifsTxt(u) { const qs = u.fiche?.qualifications || []; return qs.length ? qs.map(_lblQual).join(', ') : '—' }
function typeBenevoleTxt(u) {
  const t = u.fiche?.type_benevole
  if (t === 'medical') return 'Volontaire médical'
  if (t === 'non_medical') return 'Volontaire non médical'
  return lblRoleCompte(u.role)
}
function compteAConfigurer(u) {
  return !!(u?.fiche?.compte_a_configurer) || !(u?.email || '').trim()
}
function roleInvitDepuisFiche(u) {
  return estMedical(u) ? 'volontaire_medical' : 'volontaire_non_medical'
}
function estMedical(u) {
  const t = u?.fiche?.type_benevole
  if (t === 'medical') return true
  if (t === 'non_medical') return false
  return personneEstMedicale(u)
}
function nomPrenom(u) {
  return `${u.prenom || ''} ${u.nom || ''}`.trim() || 'Sans nom'
}
const TRIS_RH = [
  { v: 'prenom', l: 'Prénom' },
  { v: 'nom', l: 'Nom' },
  { v: 'email', l: 'E-mail' },
  { v: 'type', l: 'Type (médical / non médical)' },
  { v: 'cotisation', l: 'Cotisation (effectif d’abord)' },
  { v: 'actif', l: 'Actifs d’abord' },
  { v: 'alerte', l: 'Alertes d’abord' },
]

function cmpTxt(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'fr', { sensitivity: 'base' })
}

function triPrenom(a, b) {
  return cmpTxt(a.prenom, b.prenom) || cmpTxt(a.nom, b.nom)
}

function triNom(a, b) {
  return cmpTxt(a.nom, b.nom) || cmpTxt(a.prenom, b.prenom)
}

function triVolontaires(a, b, cle) {
  if (cle === 'nom') return triNom(a, b)
  if (cle === 'email') return cmpTxt(a.email, b.email) || triPrenom(a, b)
  if (cle === 'type') {
    const ta = typeBenevoleTxt(a)
    const tb = typeBenevoleTxt(b)
    return cmpTxt(ta, tb) || triPrenom(a, b)
  }
  if (cle === 'cotisation') {
    const aa = estMembreEffectif(a.fiche) ? 0 : 1
    const bb = estMembreEffectif(b.fiche) ? 0 : 1
    return aa - bb || triPrenom(a, b)
  }
  if (cle === 'actif') {
    const aa = a.actif === false ? 1 : 0
    const bb = b.actif === false ? 1 : 0
    return aa - bb || triPrenom(a, b)
  }
  if (cle === 'alerte') {
    const rang = { expiree: 0, bientot: 1, configurer: 2 }
    const ra = compteAConfigurer(a) ? 'configurer' : (alerteValidite(a) || '')
    const rb = compteAConfigurer(b) ? 'configurer' : (alerteValidite(b) || '')
    const va = ra in rang ? rang[ra] : 9
    const vb = rb in rang ? rang[rb] : 9
    return va - vb || triPrenom(a, b)
  }
  // Défaut : prénom
  return triPrenom(a, b)
}
function chauffeurDe(u) {
  return mentionChauffeur(qualsImplicites(u.role, u.fiche))
}
function alerteValidite(u) {
  const c = compterCompetences(lignesCompetence(u?.fiche || {}))
  if (c.expirees > 0) return 'expiree'
  if (c.bientot > 0) return 'bientot'
  return null
}

export default function Volontaires() {
  const { peutGererFiches } = useAuth()
  const [fiche, setFiche] = useState(null)
  if (!peutGererFiches()) return <Navigate to="/app" replace />
  if (fiche) return <FicheVolontaire userId={fiche} onBack={() => setFiche(null)} />
  return (
    <Page
      title="Volontaires"
      subtitle="Liste ou vignettes — tri par prénom par défaut. La fiche ouvre les coordonnées, les qualifications, les rôles (IT) et les documents."
    >
      <Membres onOpenFiche={setFiche} />
    </Page>
  )
}

function Membres({ onOpenFiche }) {
  const [membres, setMembres] = useState([])
  const [invits, setInvits] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(null)
  const [lastInvite, setLastInvite] = useState(null)
  const [msg, setMsg] = useState(null)
  const [envoiLot, setEnvoiLot] = useState(null)

  useEffect(() => { load() }, [])
  async function load() {
    setLoading(true)
    const [{ data: m }, { data: i }] = await Promise.all([
      supabase.from('profiles').select('id,prenom,nom,email,role,actif,fiche').neq('role', 'partenaire').order('prenom'),
      supabase.from('invitations').select('*').is('partenaire_id', null).eq('utilise', false).order('created_at', { ascending: false }),
    ])
    setMembres(m || []); setInvits(i || []); setLoading(false)
  }
  function flash(t, ok = true) { setMsg({ t, ok }); setTimeout(() => setMsg(null), 4000) }

  async function inviter(f) {
    const email = (f.email || '').trim()
    let profileId = f.profile_cible_id || null
    if (!profileId) {
      const { data, error } = await supabase.rpc('creer_volontaire_sans_compte', {
        p_prenom: (f.prenom || '').trim(),
        p_nom: (f.nom || '').trim(),
        p_role: f.role,
        p_telephone: (f.telephone || '').trim() || null,
      })
      if (error || !data?.ok) { flash(data?.error || error?.message || 'Impossible de créer la fiche.', false); return }
      profileId = data.id
    }
    if (!email) {
      setForm(null)
      setLastInvite(null)
      flash('Fiche créée. Vous pourrez envoyer l’invitation plus tard via « Configurer le compte ».')
      load()
      return
    }
    const code = genCode()
    const { error } = await supabase.from('invitations').insert({
      code,
      email,
      prenom: f.prenom,
      nom: f.nom,
      role: f.role,
      type_benevole: f.role === 'volontaire_medical' ? 'medical' : 'non_medical',
      profile_cible_id: profileId,
    })
    if (error) { flash(profileId && !f.profile_cible_id ? 'Fiche créée, mais invitation : ' + error.message : error.message, false); load(); return }
    // Pas d’envoi immédiat : les mails partent plus tard en lot (« Envoyer tous les mails »).
    setForm(null)
    setLastInvite({
      code,
      email,
      prenom: f.prenom,
      typeBenevole: f.role,
      mailEnvoye: false,
      mailErreur: null,
    })
    flash(`Coordonnées enregistrées pour ${f.prenom || email}. Le mail d’invitation n’est pas encore parti.`)
    load()
  }

  async function envoyerTousLesMails() {
    const aEnvoyer = invits.filter(i => i.email && !i.envoyee_le)
    if (!aEnvoyer.length) { flash('Aucun mail en attente.'); return }
    if (!confirm(`Envoyer les ${aEnvoyer.length} invitation${aEnvoyer.length > 1 ? 's' : ''} en attente ?`)) return
    setEnvoiLot({ busy: true, ok: 0, ko: 0, total: aEnvoyer.length })
    const { envoyerInvitationEmail } = await import('@/lib/envoyerInvitation')
    let ok = 0
    let ko = 0
    for (const i of aEnvoyer) {
      const r = await envoyerInvitationEmail(i.code)
      if (r.ok) ok += 1
      else ko += 1
      setEnvoiLot({ busy: true, ok, ko, total: aEnvoyer.length })
    }
    setEnvoiLot({ busy: false, ok, ko, total: aEnvoyer.length })
    flash(ko
      ? `${ok} mail${ok > 1 ? 's' : ''} envoyé${ok > 1 ? 's' : ''}, ${ko} échec${ko > 1 ? 's' : ''}.`
      : `${ok} mail${ok > 1 ? 's' : ''} d’invitation envoyé${ok > 1 ? 's' : ''}.`, !ko)
    load()
    setTimeout(() => setEnvoiLot(null), 6000)
  }
  function configurerCompte(u) {
    setLastInvite(null)
    setForm({
      prenom: u.prenom || '',
      nom: u.nom || '',
      email: (u.email || u.fiche?.email_perso || '').trim(),
      telephone: (u.fiche?.telephone || '').trim(),
      role: roleInvitDepuisFiche(u),
      profile_cible_id: u.id,
    })
  }
  async function toggle(u) {
    const { error } = await supabase.from('profiles').update({ actif: !u.actif }).eq('id', u.id)
    if (error) flash(error.message, false); else load()
  }
  async function revoquer(code) {
    if (!confirm('Révoquer cette invitation ?')) return
    await supabase.from('invitations').delete().eq('code', code); load()
  }

  return (
    <div>
      {msg && <Msg msg={msg} />}
      <div style={{ marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Btn onClick={() => { setLastInvite(null); setForm({ role: 'volontaire_non_medical', prenom: '', nom: '', email: '', telephone: '' }) }}>+ Ajouter un volontaire</Btn>
        <Btn
          kind="soft"
          onClick={() => {
            const r = telechargerContactsGoogle(membres)
            if (!r.ok) flash(r.error, false)
            else flash(`${r.count} contacts exportés pour Google (« ${r.label} »). Importez le CSV dans Contacts Google.`)
          }}
        >
          Exporter vers Google Contacts
        </Btn>
      </div>
      <p style={{ margin: '-6px 0 14px', fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        L’export CSV place tout le personnel actif dans le libellé Google « Personnes de l&apos;ASBL » (Contacts → Importer).
      </p>
      {(form || lastInvite) && (
        <Modal
          title={lastInvite
            ? 'Lien d’invitation'
            : (form.profile_cible_id ? 'Configurer le compte' : 'Ajouter un volontaire')}
          onClose={() => { setForm(null); setLastInvite(null) }}
        >
          {lastInvite ? (
            <CodeBox
              embedded
              code={lastInvite.code}
              email={lastInvite.email}
              prenom={lastInvite.prenom}
              typeBenevole={lastInvite.typeBenevole}
              mailEnvoye={lastInvite.mailEnvoye}
              mailErreur={lastInvite.mailErreur}
            />
          ) : (
            <>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 12px', lineHeight: 1.45 }}>
                Encodez prénom, nom, téléphone et e-mail maintenant. Les mails d’invitation ne partent pas tout de suite : utilisez « Envoyer tous les mails » quand la liste est prête.
              </p>
              <FormInvit
                embedded
                form={form}
                setForm={setForm}
                onSave={inviter}
                roles={TYPES_INVIT}
                roleLabel="Type de volontaire"
                titre={form.profile_cible_id ? 'Configurer le compte' : 'Ajouter un volontaire'}
                emailFacultatif
                sansEnvoiImmediat
              />
            </>
          )}
        </Modal>
      )}

      {invits.length > 0 && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontWeight: 600, color: 'var(--heading)' }}>Invitations en attente</div>
            {invits.some(i => i.email && !i.envoyee_le) && (
              <Btn
                onClick={envoyerTousLesMails}
                disabled={!!envoiLot?.busy}
                style={{ padding: '6px 12px' }}
              >
                {envoiLot?.busy
                  ? `Envoi… ${envoiLot.ok + envoiLot.ko}/${envoiLot.total}`
                  : `Envoyer tous les mails (${invits.filter(i => i.email && !i.envoyee_le).length})`}
              </Btn>
            )}
          </div>
          {envoiLot && !envoiLot.busy && (
            <div style={{ fontSize: 13, marginBottom: 10, color: envoiLot.ko ? '#C8435A' : '#3B6D11' }}>
              Lot terminé : {envoiLot.ok} envoyé{envoiLot.ok > 1 ? 's' : ''}{envoiLot.ko ? `, ${envoiLot.ko} échec${envoiLot.ko > 1 ? 's' : ''}` : ''}.
            </div>
          )}
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Les adresses sont déjà encodées. Vous pouvez envoyer un mail à la fois, ou tous ceux non envoyés d’un coup.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {invits.map(i => (
              <div key={i.code} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13 }}><span style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--accent-blue)' }}>{i.code}</span> — {i.prenom} {i.nom} ({i.email}) · <span style={{ color: 'var(--text-muted)' }}>{_lblInvit(i.role)}</span>{i.envoyee_le ? <span style={{ color: '#3B6D11' }}> · mail envoyé</span> : <span style={{ color: '#C26A12' }}> · mail en attente</span>}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  {!i.envoyee_le && <BtnEnvoyerInvitation code={i.code} onDone={load} />}
                  <BtnCopierLien code={i.code} email={i.email} />
                  <Btn kind="danger" onClick={() => revoquer(i.code)} style={{ padding: '4px 10px' }}>Révoquer</Btn>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading ? <Loading /> : (
        <GrillesVolontaires
          membres={membres}
          onOpenFiche={onOpenFiche}
          onConfigurer={configurerCompte}
          onToggle={toggle}
        />
      )}
    </div>
  )
}

function GrillesVolontaires({ membres, onOpenFiche, onConfigurer, onToggle }) {
  const [q, setQ] = useState('')
  const [filtreVal, setFiltreVal] = useState('')
  const [tri, setTri] = useState(() => {
    const t = sessionStorage.getItem('rh-volontaires-tri')
    return TRIS_RH.some(x => x.v === t) ? t : 'prenom'
  })
  const [vue, setVue] = useState(() => sessionStorage.getItem('rh-volontaires-vue') === 'liste' ? 'liste' : 'vignettes')
  const needle = q.trim().toLowerCase()
  const filtrés = membres.filter(u => {
    if (filtreVal === 'configurer' && !compteAConfigurer(u)) return false
    if (filtreVal === 'expiree' && alerteValidite(u) !== 'expiree') return false
    if (filtreVal === 'bientot' && alerteValidite(u) !== 'bientot') return false
    if (filtreVal === 'effectif' && !estMembreEffectif(u.fiche)) return false
    if (filtreVal === 'benevole' && !estBenevoleAnnee(u.fiche)) return false
    if (filtreVal === 'cotisation_manquante' && estMembreEffectif(u.fiche)) return false
    if (filtreVal === 'inactif' && appartenanceNormalisee(u.fiche?.appartenance, u.fiche?.cotisations).statut !== 'inactif') return false
    if (filtreVal === 'suspendu' && appartenanceNormalisee(u.fiche?.appartenance, u.fiche?.cotisations).statut !== 'suspendu') return false
    if (filtreVal === 'exclu' && appartenanceNormalisee(u.fiche?.appartenance, u.fiche?.cotisations).statut !== 'exclu') return false
    if (filtreVal === 'alerte') {
      const a = alerteValidite(u)
      if (a !== 'expiree' && a !== 'bientot' && !compteAConfigurer(u)) return false
    }
    if (!needle) return true
    const hay = [u.prenom, u.nom, u.email, typeBenevoleTxt(u), rolesAsblTxt(u), qualifsTxt(u), chauffeurDe(u)].join(' ').toLowerCase()
    return hay.includes(needle)
  }).slice().sort((a, b) => triVolontaires(a, b, tri))

  function choisirVue(v) {
    setVue(v)
    sessionStorage.setItem('rh-volontaires-vue', v)
  }

  function choisirTri(v) {
    setTri(v)
    sessionStorage.setItem('rh-volontaires-tri', v)
  }

  return (
    <div>
      {membres.length > 0 && (
        <div className="ha-vol-barre">
          <input
            className="ha-search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Rechercher un volontaire…"
          />
          <select
            aria-label="Trier les volontaires"
            value={tri}
            onChange={e => choisirTri(e.target.value)}
            style={{ padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 9, fontSize: 13, background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit' }}
          >
            {TRIS_RH.map(t => (
              <option key={t.v} value={t.v}>Trier : {t.l}</option>
            ))}
          </select>
          <select
            aria-label="Filtrer les validités"
            value={filtreVal}
            onChange={e => setFiltreVal(e.target.value)}
            style={{ padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 9, fontSize: 13, background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit' }}
          >
            <option value="">Tous</option>
            <option value="alerte">Alertes (validité / compte)</option>
            <option value="expiree">Validités expirées</option>
            <option value="bientot">Bientôt expirées</option>
            <option value="configurer">Compte à configurer</option>
            <option value="effectif">Membres effectifs AG {anneeCivile()}</option>
            <option value="benevole">Bénévoles {anneeCivile()}</option>
            <option value="cotisation_manquante">Cotisation AG {anneeCivile()} manquante</option>
            <option value="inactif">Membres inactifs</option>
            <option value="suspendu">Membres suspendus</option>
            <option value="exclu">Membres exclus</option>
          </select>
          <div className="ha-cal-vues" role="tablist" aria-label="Affichage des volontaires">
            <button type="button" className={'ha-tab-like' + (vue === 'liste' ? ' is-on' : '')} onClick={() => choisirVue('liste')}>Liste</button>
            <button type="button" className={'ha-tab-like' + (vue === 'vignettes' ? ' is-on' : '')} onClick={() => choisirVue('vignettes')}>Vignettes</button>
          </div>
        </div>
      )}
      {filtrés.length === 0 ? (
        <Empty
          title={needle ? 'Aucun volontaire pour cette recherche' : 'Aucun volontaire'}
          hint={needle ? 'Essayez un autre nom, e-mail ou qualification.' : 'Ajoutez un volontaire pour commencer.'}
        />
      ) : vue === 'liste' ? (
        <ListeVolontaires items={filtrés} onOpenFiche={onOpenFiche} onConfigurer={onConfigurer} onToggle={onToggle} />
      ) : (
        <div className="ha-vol-grille">
          {filtrés.map(u => (
            <TuileVolontaire key={u.id} u={u} onOpenFiche={onOpenFiche} onConfigurer={onConfigurer} onToggle={onToggle} />
          ))}
        </div>
      )}
    </div>
  )
}

function ListeVolontaires({ items, onOpenFiche, onConfigurer, onToggle }) {
  return (
    <div className="ha-vol-liste">
      {items.map(u => {
        const aConfigurer = compteAConfigurer(u)
        const ch = chauffeurDe(u)
        const alerte = alerteValidite(u)
        return (
          <div key={u.id} className="ha-vol-ligne" style={{ opacity: u.actif ? 1 : .55 }} onClick={() => onOpenFiche(u.id)} role="link" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') onOpenFiche(u.id) }}>
            <AvatarVolontaire url={u.fiche?.photo_url} prenom={u.prenom} nom={u.nom} petit />
            <span className="ha-vol-ligne-nom">
              <strong>{u.prenom} {u.nom}</strong>
              <span>
                {aConfigurer ? 'Compte à configurer' : (u.email || '—')}
                {alerte === 'expiree' ? ' · validité expirée' : alerte === 'bientot' ? ' · bientôt expirée' : ''}
                {` · ${pillStatutMembre(u.fiche).label}`}
              </span>
            </span>
            <span className="ha-vol-ligne-meta">
              {u.fiche?.telephone || '—'}
              <span>{typeBenevoleTxt(u)}{ch ? ` · ${ch}` : ''}</span>
            </span>
            <span className="ha-vol-ligne-actions" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
              <Btn kind="soft" onClick={() => onOpenFiche(u.id)} style={{ padding: '5px 10px' }}>Fiche</Btn>
              {aConfigurer && <Btn onClick={() => onConfigurer(u)} style={{ padding: '5px 10px' }}>Configurer</Btn>}
              <Btn kind={u.actif ? 'danger' : 'ok'} onClick={() => onToggle(u)} style={{ padding: '5px 10px' }}>{u.actif ? 'Désactiver' : 'Activer'}</Btn>
            </span>
          </div>
        )
      })}
    </div>
  )
}

function TuileVolontaire({ u, onOpenFiche, onConfigurer, onToggle }) {
  const aConfigurer = compteAConfigurer(u)
  const roles = libellesRolesAsblPropres(u.fiche?.roles_asbl)
  const quals = (u.fiche?.qualifications || []).map(_lblQual)
  const ch = chauffeurDe(u)
  const alerte = alerteValidite(u)
  return (
    <Card
      clickable
      onClick={() => onOpenFiche(u.id)}
      className="ha-vol-tuile"
      style={{ opacity: u.actif ? 1 : .55, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <AvatarVolontaire url={u.fiche?.photo_url} prenom={u.prenom} nom={u.nom} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {nomPrenom(u)}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {aConfigurer ? 'Compte à configurer' : (u.email || '—')}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {aConfigurer
          ? <Pill color="#BA7517" bg="#FAEEDA">Sans accès</Pill>
          : u.actif
            ? <Pill color="#3B6D11" bg="#EAF3DE">Actif</Pill>
            : <Pill color="#A32D2D" bg="#FCEBEB">Désactivé</Pill>}
        {alerte === 'expiree' && <Pill color="#A32D2D" bg="#FCEBEB">Expirée</Pill>}
        {alerte === 'bientot' && <Pill color="#BA7517" bg="#FAEEDA">Bientôt</Pill>}
        <Pill>{typeBenevoleTxt(u)}</Pill>
        {ch === 'Chauffeur' && <Pill color="#6A4A00" bg="#F8E7B0">Chauffeur</Pill>}
        {ch === 'Pas chauffeur' && <Pill color="#5C5346" bg="var(--bg-alt)">Pas chauffeur</Pill>}
        {roles.slice(0, 2).map(r => <Pill key={r}>{r}</Pill>)}
        {quals.filter(q => q !== 'Chauffeur').slice(0, 2).map(q => <Pill key={q} color="var(--accent-blue)" bg="var(--blue-light)">{q}</Pill>)}
      </div>
      <div
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        <Btn kind="soft" onClick={() => onOpenFiche(u.id)} style={{ padding: '5px 10px' }}>Fiche</Btn>
        {aConfigurer && <Btn onClick={() => onConfigurer(u)} style={{ padding: '5px 10px' }}>Configurer le compte</Btn>}
        <Btn kind={u.actif ? 'danger' : 'ok'} onClick={() => onToggle(u)} style={{ padding: '5px 10px' }}>{u.actif ? 'Désactiver' : 'Activer'}</Btn>
      </div>
    </Card>
  )
}

function AvatarVolontaire({ url, prenom, nom, petit }) {
  const initiales = `${(prenom || '').charAt(0)}${(nom || '').charAt(0)}`.toUpperCase()
  const taille = petit ? 40 : 52
  return (
    <div style={{
      width: taille, height: taille, borderRadius: 99, overflow: 'hidden', flexShrink: 0,
      background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center',
      fontSize: 16, fontWeight: 700, boxShadow: '0 0 0 3px var(--ring)',
    }}>
      {url
        ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : (initiales || '?')}
    </div>
  )
}

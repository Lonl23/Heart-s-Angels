import { useEffect, useState, useCallback } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Empty, Loading, Btn, F, TA, Sel, Modal, Flash } from '@/components/ui'
import { SCHEMAS, schemaPourPlaque, aSchemaCarrosserie } from '@/modules/souhaits/carrosserieSchemas'
import { CarrosserieVue } from '@/modules/souhaits/CheckCarrosserie'
import {
  prochainControleTechnique,
  prochainEntretien,
  jaugeDepenses,
  fmtEuro,
  fmtKm,
  fmtDate,
  ajouterMois,
} from './flotteHelpers'
import CompteurAnneau, { RangCompteurs } from './CompteurAnneau'
import { pajDevices } from '@/modules/souhaits/pajTracking'

const BUCKET = 'flotte-docs'
const MIME_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']

const DOCS = [
  { key: 'controle_technique', label: 'Contrôle technique', besoinValidite: true },
  { key: 'assurance', label: 'Assurance', besoinValidite: true },
  { key: 'immatriculation', label: 'Certificat d’immatriculation', besoinValidite: false },
]

const SCHEMA_OPTS = [
  { v: '', l: '— Aucun schéma SVG —' },
  ...Object.values(SCHEMAS).map(s => ({ v: s.id, l: s.label })),
]

const TYPE_DEPENSE = [
  { v: 'carburant', l: 'Carburant' },
  { v: 'reparation', l: 'Réparation / facture' },
  { v: 'autre', l: 'Autre' },
]

function Badge({ children, c, bg }) {
  return (
    <span style={{
      fontSize: 12, fontWeight: 650, borderRadius: 99, padding: '3px 8px',
      color: c, background: bg, whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  )
}

function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `d${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

async function signedUrl(path, bucket = BUCKET) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Ouverture impossible')
  return data.signedUrl
}

function statutDoc(meta, besoinValidite) {
  if (!meta?.path) return { t: 'Manquant', c: '#A32D2D', bg: '#FCEBEB' }
  if (!besoinValidite || !meta.date_validite) return { t: 'Présent', c: '#3B6D11', bg: '#EAF3DE' }
  const today = new Date().toISOString().slice(0, 10)
  const bientôt = new Date()
  bientôt.setDate(bientôt.getDate() + 45)
  const lim = bientôt.toISOString().slice(0, 10)
  if (meta.date_validite < today) return { t: `Expiré (${fmtDate(meta.date_validite)})`, c: '#A32D2D', bg: '#FCEBEB' }
  if (meta.date_validite <= lim) return { t: `Expire le ${fmtDate(meta.date_validite)}`, c: '#9A6700', bg: '#FFF3CD' }
  return { t: `Valide jusqu’au ${fmtDate(meta.date_validite)}`, c: '#3B6D11', bg: '#EAF3DE' }
}

const SELECT_VEH = 'id,plaque,libelle,actif,notes,marque,modele,schema_carrosserie,dernier_km,carrosserie,documents,created_at,transporte_patients,entretien_tous_les_mois,entretien_tous_les_km,entretien_dernier_le,entretien_dernier_km,paj_device_id,paj_device_name,paj_share_viewcheck,paj_last_lat,paj_last_lng,paj_last_speed,paj_last_at'

/** Extrait id + viewcheck d’un lien PAJ stand-alone (viewmode_<id>_<hash>). */
export function parseLienPartagePaj(raw) {
  const s = String(raw || '').trim()
  const m = s.match(/viewmode_(\d+)_([a-f0-9]{16,})/i)
  if (!m) return null
  return { deviceId: m[1], viewcheck: m[2].toLowerCase() }
}

function lienPartageAffiche(vehicule) {
  if (vehicule?.paj_device_id && vehicule?.paj_share_viewcheck) {
    return `https://v2.finder-portal.com/stand-alone-page/viewmode_${vehicule.paj_device_id}_${vehicule.paj_share_viewcheck}`
  }
  return vehicule?.paj_share_viewcheck || ''
}

export default function Flotte() {
  const auth = useAuth()
  const [vehicules, setVehicules] = useState(null)
  const [lieux, setLieux] = useState([])
  const [totaux, setTotaux] = useState({})
  const [err, setErr] = useState(null)
  const [okMsg, setOkMsg] = useState(null)
  const [selId, setSelId] = useState(null)
  const [ajout, setAjout] = useState(false)

  const ok = auth.canAccess?.('stock') || auth.peutGererStock?.()
  const peutEcrire = auth.peutGererStock?.() || auth.peutGererApp?.()

  const reload = useCallback(async () => {
    const [v, l] = await Promise.all([
      supabase.from('plaques_vehicules').select(SELECT_VEH).order('plaque'),
      supabase.from('stock_lieux').select('id,nom,plaque').not('plaque', 'is', null),
    ])
    if (v.error) setErr(v.error.message)
    else {
      setVehicules(v.data || [])
      const map = {}
      await Promise.all((v.data || []).map(async row => {
        const { data } = await supabase.rpc('resume_depenses_vehicule', { p_plaque: row.plaque })
        if (data?.ok) {
          map[row.id] = {
            total: Number(data.total) || 0,
            par_type: data.par_type || {},
          }
        }
      }))
      setTotaux(map)
    }
    if (!l.error) setLieux(l.data || [])
  }, [])

  useEffect(() => {
    if (!ok) return
    reload()
  }, [ok, reload])

  if (!ok) return <Navigate to="/app" replace />

  const lieuParPlaque = Object.fromEntries(
    (lieux || []).filter(x => x.plaque).map(x => [String(x.plaque).toUpperCase().replace(/[^A-Z0-9]/g, ''), x]),
  )

  const selection = (vehicules || []).find(v => v.id === selId) || null

  if (selection) {
    return (
      <FicheVehicule
        vehicule={selection}
        lieu={lieuParPlaque[String(selection.plaque || '').toUpperCase().replace(/[^A-Z0-9]/g, '')]}
        peutEcrire={peutEcrire}
        totalListe={totaux[selection.id]?.total}
        parTypeListe={totaux[selection.id]?.par_type}
        onBack={() => { setSelId(null); setOkMsg(null); setErr(null) }}
        onSaved={async (msg) => {
          setOkMsg(msg || 'Enregistré.')
          await reload()
        }}
        onErr={setErr}
      />
    )
  }

  return (
    <Page
      title="Flotte"
      subtitle="Entretien, contrôle technique, dépenses, carrosserie et tracking PAJ GPS par véhicule."
      action={(
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {peutEcrire && <Btn onClick={() => setAjout(true)}>Ajouter un véhicule</Btn>}
          <Link to="/app/stock"><Btn kind="soft">Ouvrir le stock ›</Btn></Link>
        </div>
      )}
    >
      {err && <Flash kind="err">{err}</Flash>}
      {okMsg && <Flash kind="ok">{okMsg}</Flash>}
      {vehicules && vehicules.length > 0 && (
        <Flash kind="ok">
          Tracking PAJ : ouvrez une fiche véhicule → section <strong>Tracking PAJ GPS</strong> pour lier le boîtier.
          La position live apparaît aussi dans Souhaits → Suivi terrain.
        </Flash>
      )}

      {vehicules === null ? <Loading /> : vehicules.length === 0 ? (
        <Empty
          title="Aucun véhicule"
          hint="Ajoutez la première plaque de la flotte."
          action={peutEcrire ? <Btn onClick={() => setAjout(true)}>Ajouter un véhicule</Btn> : null}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {vehicules.map(v => {
            const cle = String(v.plaque || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
            const lieu = lieuParPlaque[cle]
            const marks = Array.isArray(v.carrosserie?.marks) ? v.carrosserie.marks : []
            const ct = prochainControleTechnique(v)
            const ent = prochainEntretien(v)
            const depInfo = totaux[v.id] || { total: 0, par_type: {} }
            const dep = jaugeDepenses(depInfo.total, depInfo.par_type)
            return (
              <Card
                key={v.id}
                clickable
                onClick={() => { setSelId(v.id); setErr(null); setOkMsg(null) }}
                style={{ padding: '14px 16px', opacity: v.actif === false ? 0.6 : 1, cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 750, color: 'var(--heading)', letterSpacing: 0.3, fontSize: 16 }}>
                      {v.plaque}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>
                      {[v.libelle, v.marque, v.modele].filter(Boolean).join(' · ') || 'Sans libellé'}
                      {lieu ? ` · stock : ${lieu.nom}` : ''}
                      {v.transporte_patients !== false ? ' · transport patients' : ''}
                      {' · '}{fmtKm(v.dernier_km)}
                      {v.paj_device_id != null
                        ? ` · PAJ ${v.paj_device_name || `#${v.paj_device_id}`}`
                        : ' · sans tracker PAJ'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Badge
                      c={v.paj_device_id != null ? '#0E4A5A' : '#7A7470'}
                      bg={v.paj_device_id != null ? 'rgba(27,176,206,.18)' : 'var(--bg-alt)'}
                    >
                      {v.paj_device_id != null ? 'PAJ GPS' : 'Sans PAJ'}
                    </Badge>
                    <Badge
                      c={marks.length ? '#8B1A2B' : '#3B6D11'}
                      bg={marks.length ? '#fce7eb' : '#EAF3DE'}
                    >
                      {marks.length ? `${marks.length} dégât${marks.length > 1 ? 's' : ''}` : 'Carrosserie OK'}
                    </Badge>
                    <Badge
                      c={v.actif === false ? '#7A7470' : '#0E4A5A'}
                      bg={v.actif === false ? 'var(--bg-alt)' : 'rgba(27,176,206,.15)'}
                    >
                      {v.actif === false ? 'Inactif' : 'Actif'}
                    </Badge>
                  </div>
                </div>
                <RangCompteurs>
                  <CompteurAnneau
                    titre={ct.titre}
                    valeur={ct.centre}
                    sous={ct.sous}
                    ratio={ct.ratio}
                    urgent={ct.urgent}
                    taille={132}
                  />
                  <CompteurAnneau
                    titre={ent.titre}
                    valeur={ent.centre}
                    sous={ent.sous}
                    ratio={ent.ratio}
                    urgent={ent.urgent}
                    taille={132}
                  />
                  <CompteurAnneau
                    titre={dep.titre}
                    valeur={dep.centre}
                    sous={dep.sous}
                    ratio={dep.ratio}
                    taille={132}
                  />
                </RangCompteurs>
              </Card>
            )
          })}
        </div>
      )}

      {ajout && (
        <ModalAjout
          onClose={() => setAjout(false)}
          onCreated={async (id) => {
            setAjout(false)
            setOkMsg('Véhicule ajouté.')
            await reload()
            if (id) setSelId(id)
          }}
          onErr={setErr}
        />
      )}
    </Page>
  )
}

function ModalAjout({ onClose, onCreated, onErr }) {
  const [plaque, setPlaque] = useState('')
  const [libelle, setLibelle] = useState('')
  const [schema, setSchema] = useState('')
  const [patients, setPatients] = useState('1')
  const [busy, setBusy] = useState(false)

  async function creer() {
    const p = plaque.trim()
    if (!p) { onErr?.('Indiquez la plaque.'); return }
    setBusy(true)
    const row = {
      plaque: p,
      libelle: libelle.trim() || null,
      actif: true,
      transporte_patients: patients === '1',
      schema_carrosserie: schema || (schemaPourPlaque(p)?.id || null),
      documents: {},
      carrosserie: { marks: [] },
    }
    const { data, error } = await supabase.from('plaques_vehicules').insert(row).select('id').single()
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onCreated?.(data?.id)
  }

  return (
    <Modal
      title="Ajouter un véhicule"
      onClose={onClose}
      footer={(
        <>
          <Btn kind="soft" onClick={onClose} disabled={busy}>Annuler</Btn>
          <Btn onClick={creer} disabled={busy}>{busy ? 'Création…' : 'Créer'}</Btn>
        </>
      )}
    >
      <F label="Plaque" value={plaque} set={setPlaque} placeholder="2-BNZ-474" required />
      <F label="Libellé" value={libelle} set={setLibelle} placeholder="Ambulance mulet Jemeppe" />
      <Sel label="Schéma carrosserie" value={schema} set={setSchema} options={SCHEMA_OPTS} />
      <Sel
        label="Transport de patients"
        value={patients}
        set={setPatients}
        options={[
          { v: '1', l: 'Oui — CT tous les 6 mois' },
          { v: '0', l: 'Non — CT annuel conseillé' },
        ]}
      />
    </Modal>
  )
}

function FicheVehicule({ vehicule, lieu, peutEcrire, totalListe, parTypeListe, onBack, onSaved, onErr }) {
  const [plaque, setPlaque] = useState(vehicule.plaque || '')
  const [libelle, setLibelle] = useState(vehicule.libelle || '')
  const [marque, setMarque] = useState(vehicule.marque || '')
  const [modele, setModele] = useState(vehicule.modele || '')
  const [notes, setNotes] = useState(vehicule.notes || '')
  const [actif, setActif] = useState(vehicule.actif !== false)
  const [patients, setPatients] = useState(vehicule.transporte_patients !== false)
  const [schema, setSchema] = useState(vehicule.schema_carrosserie || '')
  const [km, setKm] = useState(vehicule.dernier_km != null ? String(vehicule.dernier_km) : '')
  const [entMois, setEntMois] = useState(vehicule.entretien_tous_les_mois != null ? String(vehicule.entretien_tous_les_mois) : '')
  const [entKm, setEntKm] = useState(vehicule.entretien_tous_les_km != null ? String(vehicule.entretien_tous_les_km) : '')
  const [entDernierLe, setEntDernierLe] = useState(vehicule.entretien_dernier_le || '')
  const [entDernierKm, setEntDernierKm] = useState(vehicule.entretien_dernier_km != null ? String(vehicule.entretien_dernier_km) : '')
  const [docs, setDocs] = useState(vehicule.documents || {})
  const [pajDeviceId, setPajDeviceId] = useState(vehicule.paj_device_id != null ? String(vehicule.paj_device_id) : '')
  const [pajDeviceName, setPajDeviceName] = useState(vehicule.paj_device_name || '')
  const [pajShare, setPajShare] = useState(lienPartageAffiche(vehicule))
  const [pajDevicesList, setPajDevicesList] = useState([])
  const [pajBusy, setPajBusy] = useState(false)
  const [hist, setHist] = useState(null)
  const [depenses, setDepenses] = useState(null)
  const [busy, setBusy] = useState(false)
  const [docBusy, setDocBusy] = useState(null)
  const marks = Array.isArray(vehicule.carrosserie?.marks) ? vehicule.carrosserie.marks : []

  const vehSnap = {
    ...vehicule,
    documents: docs,
    transporte_patients: patients,
    entretien_tous_les_mois: entMois === '' ? null : Number(entMois),
    entretien_tous_les_km: entKm === '' ? null : Number(entKm),
    entretien_dernier_le: entDernierLe || null,
    entretien_dernier_km: entDernierKm === '' ? null : Number(String(entDernierKm).replace(',', '.')),
    dernier_km: km === '' ? null : Number(String(km).replace(',', '.')),
  }
  const ctBadge = prochainControleTechnique(vehSnap)
  const entBadge = prochainEntretien(vehSnap)

  useEffect(() => {
    setPlaque(vehicule.plaque || '')
    setLibelle(vehicule.libelle || '')
    setMarque(vehicule.marque || '')
    setModele(vehicule.modele || '')
    setNotes(vehicule.notes || '')
    setActif(vehicule.actif !== false)
    setPatients(vehicule.transporte_patients !== false)
    setSchema(vehicule.schema_carrosserie || '')
    setKm(vehicule.dernier_km != null ? String(vehicule.dernier_km) : '')
    setEntMois(vehicule.entretien_tous_les_mois != null ? String(vehicule.entretien_tous_les_mois) : '')
    setEntKm(vehicule.entretien_tous_les_km != null ? String(vehicule.entretien_tous_les_km) : '')
    setEntDernierLe(vehicule.entretien_dernier_le || '')
    setEntDernierKm(vehicule.entretien_dernier_km != null ? String(vehicule.entretien_dernier_km) : '')
    setDocs(vehicule.documents || {})
    setPajDeviceId(vehicule.paj_device_id != null ? String(vehicule.paj_device_id) : '')
    setPajDeviceName(vehicule.paj_device_name || '')
    setPajShare(lienPartageAffiche(vehicule))
  }, [vehicule])

  const chargerDepenses = useCallback(async () => {
    const { data, error } = await supabase.rpc('resume_depenses_vehicule', { p_plaque: vehicule.plaque })
    if (error) setDepenses({ total: 0, lignes: [], tickets: [], par_type: {} })
    else setDepenses(data || { total: 0, lignes: [], tickets: [], par_type: {} })
  }, [vehicule.plaque])

  useEffect(() => {
    let cancel = false
    ;(async () => {
      const { data, error } = await supabase.rpc('historique_km_vehicule', {
        p_plaque: vehicule.plaque,
        p_limite: 15,
      })
      if (cancel) return
      if (error) setHist([])
      else setHist(Array.isArray(data?.lignes) ? data.lignes : [])
    })()
    return () => { cancel = true }
  }, [vehicule.plaque, vehicule.dernier_km])

  useEffect(() => { chargerDepenses() }, [chargerDepenses])

  async function sauverIdentite() {
    if (!peutEcrire) return
    const p = plaque.trim()
    if (!p) { onErr?.('Plaque obligatoire.'); return }
    setBusy(true)
    const patch = {
      plaque: p,
      libelle: libelle.trim() || null,
      marque: marque.trim() || null,
      modele: modele.trim() || null,
      notes: notes.trim() || null,
      actif,
      transporte_patients: patients,
      schema_carrosserie: schema || null,
      dernier_km: km.trim() === '' ? null : Number(String(km).replace(',', '.')),
      entretien_tous_les_mois: entMois.trim() === '' ? null : Number(entMois),
      entretien_tous_les_km: entKm.trim() === '' ? null : Number(entKm),
      entretien_dernier_le: entDernierLe || null,
      entretien_dernier_km: entDernierKm.trim() === '' ? null : Number(String(entDernierKm).replace(',', '.')),
      documents: docs,
      paj_device_id: pajDeviceId.trim() === '' ? null : Number(pajDeviceId),
      paj_device_name: pajDeviceName.trim() || null,
      paj_share_viewcheck: (() => {
        const parsed = parseLienPartagePaj(pajShare)
        if (parsed) return parsed.viewcheck
        const brut = pajShare.trim().toLowerCase()
        if (!brut) return null
        if (/^[a-f0-9]{16,}$/.test(brut)) return brut
        return undefined
      })(),
    }
    if (patch.paj_share_viewcheck === undefined) {
      setBusy(false); onErr?.('Lien de partage PAJ invalide.'); return
    }
    if (patch.paj_device_id != null && !Number.isFinite(patch.paj_device_id)) {
      setBusy(false); onErr?.('ID boîtier PAJ invalide.'); return
    }
    if (patch.dernier_km != null && !Number.isFinite(patch.dernier_km)) {
      setBusy(false); onErr?.('Kilométrage invalide.'); return
    }
    if (patch.entretien_tous_les_mois != null && !Number.isFinite(patch.entretien_tous_les_mois)) {
      setBusy(false); onErr?.('Intervalle mois invalide.'); return
    }
    if (patch.entretien_tous_les_km != null && !Number.isFinite(patch.entretien_tous_les_km)) {
      setBusy(false); onErr?.('Intervalle km invalide.'); return
    }
    const { error } = await supabase.from('plaques_vehicules').update(patch).eq('id', vehicule.id)
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onSaved?.('Fiche véhicule enregistrée.')
  }

  async function uploadDoc(key, file, dateValidite) {
    if (!peutEcrire || !file) return
    if (file.size > 15 * 1024 * 1024) { onErr?.('Document trop lourd (max 15 Mo).'); return }
    if (file.type && !MIME_OK.includes(file.type)) { onErr?.('Format accepté : PDF, JPG ou PNG.'); return }
    setDocBusy(key)
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
    const path = `${vehicule.id}/${key}/${uid()}.${ext}`
    const up = await supabase.storage.from(BUCKET).upload(path, file, {
      upsert: false,
      contentType: file.type || undefined,
    })
    if (up.error) { setDocBusy(null); onErr?.(up.error.message); return }
    const prev = docs[key]?.path
    const auj = new Date().toISOString().slice(0, 10)
    let validite = dateValidite || null
    // Transport patients → CT tous les 6 mois
    if (key === 'controle_technique' && !validite && patients) {
      validite = ajouterMois(auj, 6)
    }
    const meta = {
      path,
      nom: file.name,
      mime: file.type || null,
      date_fait: auj,
      date_validite: validite,
      uploaded_at: new Date().toISOString(),
    }
    const next = { ...docs, [key]: meta }
    const { error } = await supabase.from('plaques_vehicules').update({ documents: next }).eq('id', vehicule.id)
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]).catch(() => {})
      setDocBusy(null)
      onErr?.(error.message)
      return
    }
    if (prev) await supabase.storage.from(BUCKET).remove([prev]).catch(() => {})
    setDocs(next)
    setDocBusy(null)
    onSaved?.(key === 'controle_technique' && patients
      ? 'CT enregistré — validité +6 mois (transport patients).'
      : 'Document enregistré.')
  }

  async function majValidite(key, dateValidite) {
    if (!peutEcrire || !docs[key]?.path) return
    const next = { ...docs, [key]: { ...docs[key], date_validite: dateValidite || null } }
    const { error } = await supabase.from('plaques_vehicules').update({ documents: next }).eq('id', vehicule.id)
    if (error) { onErr?.(error.message); return }
    setDocs(next)
  }

  async function ouvrirDoc(key) {
    const path = docs[key]?.path
    if (!path) return
    try {
      window.open(await signedUrl(path), '_blank', 'noopener')
    } catch (e) {
      onErr?.(e.message)
    }
  }

  async function retirerDoc(key) {
    if (!peutEcrire || !docs[key]?.path) return
    if (!confirm('Retirer ce document ?')) return
    const path = docs[key].path
    const next = { ...docs }
    delete next[key]
    const { error } = await supabase.from('plaques_vehicules').update({ documents: next }).eq('id', vehicule.id)
    if (error) { onErr?.(error.message); return }
    await supabase.storage.from(BUCKET).remove([path]).catch(() => {})
    setDocs(next)
    onSaved?.('Document retiré.')
  }

  const schemaId = schema || vehicule.schema_carrosserie
  const aSchema = aSchemaCarrosserie(plaque, schemaId)
  const total = depenses?.total != null ? Number(depenses.total) : totalListe
  const parType = depenses?.par_type || parTypeListe || {}
  const depJauge = jaugeDepenses(total || 0, parType)

  return (
    <Page
      title={vehicule.plaque}
      subtitle={[vehicule.libelle, lieu ? `Stock : ${lieu.nom}` : null].filter(Boolean).join(' · ') || 'Fiche véhicule'}
      action={<Btn kind="soft" onClick={onBack}>‹ Retour flotte</Btn>}
    >
      <Card style={{ marginBottom: 14, padding: '16px 12px 18px' }}>
        <RangCompteurs>
          <CompteurAnneau
            titre={ctBadge.titre}
            valeur={ctBadge.centre}
            sous={ctBadge.sous}
            ratio={ctBadge.ratio}
            urgent={ctBadge.urgent}
          />
          <CompteurAnneau
            titre={entBadge.titre}
            valeur={entBadge.centre}
            sous={entBadge.sous}
            ratio={entBadge.ratio}
            urgent={entBadge.urgent}
          />
          <CompteurAnneau
            titre={depJauge.titre}
            valeur={depJauge.centre}
            sous={depJauge.sous}
            ratio={depJauge.ratio}
          />
        </RangCompteurs>
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>Identité</SectionTitre>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <F label="Plaque" value={plaque} set={setPlaque} disabled={!peutEcrire} />
          <F label="Libellé" value={libelle} set={setLibelle} disabled={!peutEcrire} />
          <F label="Marque" value={marque} set={setMarque} disabled={!peutEcrire} placeholder="Ford" />
          <F label="Modèle" value={modele} set={setModele} disabled={!peutEcrire} placeholder="Transit L2H2" />
          <Sel label="Schéma carrosserie" value={schema} set={setSchema} options={SCHEMA_OPTS} disabled={!peutEcrire} />
          <Sel
            label="Statut"
            value={actif ? '1' : '0'}
            set={v => setActif(v === '1')}
            options={[{ v: '1', l: 'Actif' }, { v: '0', l: 'Inactif' }]}
            disabled={!peutEcrire}
          />
          <Sel
            label="Transport de patients"
            value={patients ? '1' : '0'}
            set={v => setPatients(v === '1')}
            options={[
              { v: '1', l: 'Oui — CT tous les 6 mois' },
              { v: '0', l: 'Non' },
            ]}
            disabled={!peutEcrire}
          />
        </div>
        <TA label="Notes" value={notes} set={setNotes} rows={2} disabled={!peutEcrire} placeholder="Observations flotte…" />
        {peutEcrire && (
          <Btn onClick={sauverIdentite} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer la fiche'}</Btn>
        )}
      </Card>

      <Card style={{ marginBottom: 14, borderColor: 'rgba(27,176,206,.45)' }}>
        <SectionTitre>Tracking PAJ GPS</SectionTitre>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 12px', lineHeight: 1.45 }}>
          Boîtier installé dans ce véhicule. Collez le lien de partage PAJ, ou encodez l’ID.
          Avec le compte Vault, chargez la liste pour choisir. Position live : Souhaits → Suivi terrain.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <F
            label="Lien de partage PAJ"
            value={pajShare}
            set={v => {
              setPajShare(v)
              const parsed = parseLienPartagePaj(v)
              if (parsed) setPajDeviceId(parsed.deviceId)
            }}
            disabled={!peutEcrire}
            placeholder="https://v2.finder-portal.com/stand-alone-page/viewmode_…"
          />
          <F
            label="ID boîtier PAJ"
            value={pajDeviceId}
            set={setPajDeviceId}
            disabled={!peutEcrire}
            placeholder="ex. 123456"
          />
          <F label="Nom boîtier" value={pajDeviceName} set={setPajDeviceName} disabled={!peutEcrire} placeholder="Ambulance 1" />
          {pajDevicesList.length > 0 && (
            <Sel
              label="Choisir dans la liste PAJ"
              value={pajDeviceId}
              set={v => {
                setPajDeviceId(v)
                const hit = pajDevicesList.find(d => String(d.id) === String(v))
                if (hit?.name) setPajDeviceName(hit.name)
              }}
              disabled={!peutEcrire}
              options={[
                { v: '', l: '— Aucun —' },
                ...pajDevicesList.map(d => ({
                  v: String(d.id),
                  l: [d.name || `Boîtier ${d.id}`, d.imei && `IMEI ${d.imei}`].filter(Boolean).join(' · '),
                })),
              ]}
            />
          )}
        </div>
        {vehicule.paj_last_at && (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 8 }}>
            Dernière position connue :
            {vehicule.paj_last_lat != null && vehicule.paj_last_lng != null
              ? ` ${Number(vehicule.paj_last_lat).toFixed(5)}, ${Number(vehicule.paj_last_lng).toFixed(5)}`
              : ' —'}
            {vehicule.paj_last_speed != null ? ` · ${vehicule.paj_last_speed} km/h` : ''}
            {` · ${new Date(vehicule.paj_last_at).toLocaleString('fr-BE')}`}
          </div>
        )}
        {peutEcrire && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <Btn
              kind="soft"
              disabled={pajBusy}
              onClick={async () => {
                setPajBusy(true)
                try {
                  const data = await pajDevices()
                  setPajDevicesList(data.devices || [])
                  onSaved?.(`${(data.devices || []).length} boîtier(s) PAJ chargés.`)
                } catch (e) {
                  onErr?.(e.message || 'Liste PAJ indisponible (compte Vault ou accès portail manquant). Vous pouvez encoder l’ID à la main.')
                } finally {
                  setPajBusy(false)
                }
              }}
            >
              {pajBusy ? '…' : 'Charger la liste PAJ'}
            </Btn>
            <Btn onClick={sauverIdentite} disabled={busy}>{busy ? '…' : 'Enregistrer le lien'}</Btn>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>Entretien</SectionTitre>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 12px', lineHeight: 1.45 }}>
          Paramétrez l’intervalle en mois et/ou en kilomètres. Le compteur affiche le prochain passage le plus proche.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <F label="Tous les (mois)" value={entMois} set={setEntMois} disabled={!peutEcrire} placeholder="12" />
          <F label="Tous les (km)" value={entKm} set={setEntKm} disabled={!peutEcrire} placeholder="15000" />
          <F label="Dernier entretien" type="date" value={entDernierLe} set={setEntDernierLe} disabled={!peutEcrire} />
          <F label="Km au dernier entretien" value={entDernierKm} set={setEntDernierKm} disabled={!peutEcrire} placeholder="130000" />
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>{entBadge.label}</div>
        {peutEcrire && (
          <div style={{ marginTop: 12 }}>
            <Btn kind="soft" onClick={sauverIdentite} disabled={busy}>Enregistrer l’entretien</Btn>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>Kilométrage</SectionTitre>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 160px', maxWidth: 240 }}>
            <F label="Dernier km connu" value={km} set={setKm} disabled={!peutEcrire} placeholder="134062" />
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', paddingBottom: 18 }}>
            Mis à jour aussi depuis les relevés mission.
          </div>
        </div>
        {hist === null ? (
          <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>Chargement historique…</div>
        ) : hist.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun relevé mission pour cette plaque.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            {hist.map((h, i) => (
              <div key={i} style={{
                display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap',
                fontSize: 13, padding: '8px 10px', background: 'var(--bg-alt)', borderRadius: 8,
              }}>
                <span style={{ color: 'var(--text)' }}>
                  {h.titre || 'Mission'}
                  {h.date_souhaitee ? ` · ${fmtDate(h.date_souhaitee)}` : ''}
                </span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {h.kms_depart != null ? `Départ ${fmtKm(h.kms_depart)}` : ''}
                  {h.kms_depart != null && h.kms_retour != null ? ' → ' : ''}
                  {h.kms_retour != null ? `Retour ${fmtKm(h.kms_retour)}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
        {peutEcrire && (
          <div style={{ marginTop: 10 }}>
            <Btn kind="soft" onClick={sauverIdentite} disabled={busy}>Enregistrer le km</Btn>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>
          Documents
          {patients ? (
            <span style={{ marginLeft: 8, fontWeight: 500, fontSize: 12.5, color: 'var(--text-muted)' }}>
              CT patients : tous les 6 mois
            </span>
          ) : null}
        </SectionTitre>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {DOCS.map(d => (
            <DocLigne
              key={d.key}
              def={d}
              meta={docs[d.key]}
              busy={docBusy === d.key}
              peutEcrire={peutEcrire}
              onUpload={(file, dateV) => uploadDoc(d.key, file, dateV)}
              onValidite={dateV => majValidite(d.key, dateV)}
              onOpen={() => ouvrirDoc(d.key)}
              onRemove={() => retirerDoc(d.key)}
              hintValidite={d.key === 'controle_technique' && patients
                ? 'Laissé vide → +6 mois automatiquement'
                : null}
            />
          ))}
        </div>
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SectionDepenses
          vehicule={vehicule}
          depenses={depenses}
          peutEcrire={peutEcrire}
          onErr={onErr}
          onChanged={async () => {
            await chargerDepenses()
            onSaved?.('Dépenses mises à jour.')
          }}
        />
      </Card>

      <Card>
        <SectionTitre>
          Carrosserie
          <span style={{ marginLeft: 8, fontWeight: 500, fontSize: 13, color: 'var(--text-muted)' }}>
            {marks.length
              ? `${marks.length} marque${marks.length > 1 ? 's' : ''} de dégât`
              : 'aucune marque'}
          </span>
        </SectionTitre>
        {!aSchema ? (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Pas de schéma SVG pour ce véhicule.
            {peutEcrire ? ' Choisissez un schéma puis enregistrez.' : ''}
          </div>
        ) : (
          <>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
              Vue des dégâts connus pour {schemaPourPlaque(plaque, schemaId)?.label || schemaId}.
            </div>
            <CarrosserieVue plaque={plaque} schemaForce={schemaId} marks={marks} />
          </>
        )}
      </Card>
    </Page>
  )
}

function SectionDepenses({ vehicule, depenses, peutEcrire, onErr, onChanged }) {
  const [type, setType] = useState('reparation')
  const [montant, setMontant] = useState('')
  const [dateD, setDateD] = useState(new Date().toISOString().slice(0, 10))
  const [libelle, setLibelle] = useState('')
  const [fichier, setFichier] = useState(null)
  const [busy, setBusy] = useState(false)
  const [ticketBusy, setTicketBusy] = useState(null)

  const lignes = Array.isArray(depenses?.lignes) ? depenses.lignes : []
  const tickets = Array.isArray(depenses?.tickets) ? depenses.tickets : []
  const total = Number(depenses?.total) || 0
  const par = depenses?.par_type || {}

  async function ajouter() {
    if (!peutEcrire) return
    const m = Number(String(montant).replace(',', '.'))
    if (!Number.isFinite(m) || m < 0) { onErr?.('Montant invalide.'); return }
    if (fichier && fichier.size > 15 * 1024 * 1024) { onErr?.('Document trop lourd (max 15 Mo).'); return }
    if (fichier?.type && !MIME_OK.includes(fichier.type)) { onErr?.('Format accepté : PDF, JPG ou PNG.'); return }
    setBusy(true)
    let path = null
    let nom = null
    let mime = null
    if (fichier) {
      const ext = (fichier.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
      path = `${vehicule.id}/depenses/${uid()}.${ext}`
      const up = await supabase.storage.from(BUCKET).upload(path, fichier, {
        upsert: false,
        contentType: fichier.type || undefined,
      })
      if (up.error) { setBusy(false); onErr?.(up.error.message); return }
      nom = fichier.name
      mime = fichier.type || null
    }
    const { error } = await supabase.from('vehicule_depenses').insert({
      vehicule_id: vehicule.id,
      type,
      montant: m,
      date_depense: dateD || new Date().toISOString().slice(0, 10),
      libelle: libelle.trim() || null,
      document_path: path,
      document_nom: nom,
      document_mime: mime,
    })
    if (error) {
      if (path) await supabase.storage.from(BUCKET).remove([path]).catch(() => {})
      setBusy(false)
      onErr?.(error.message)
      return
    }
    setBusy(false)
    setMontant('')
    setLibelle('')
    setFichier(null)
    setType('reparation')
    await onChanged?.()
  }

  async function retirer(ligne) {
    if (!peutEcrire || !confirm('Retirer cette dépense ?')) return
    if (ligne.document_path && !ligne.souhait_id) {
      await supabase.storage.from(BUCKET).remove([ligne.document_path]).catch(() => {})
    }
    const { error } = await supabase.from('vehicule_depenses').delete().eq('id', ligne.id)
    if (error) { onErr?.(error.message); return }
    await onChanged?.()
  }

  async function ouvrir(ligne) {
    if (!ligne.document_path) return
    try {
      const bucket = ligne.souhait_id ? 'mission-photos' : BUCKET
      window.open(await signedUrl(ligne.document_path, bucket), '_blank', 'noopener')
    } catch (e) {
      onErr?.(e.message)
    }
  }

  async function remplirTicket(t, montantStr) {
    const m = Number(String(montantStr).replace(',', '.'))
    if (!Number.isFinite(m) || m < 0) { onErr?.('Montant invalide.'); return }
    setTicketBusy(`${t.souhait_id}:${t.ticket_slot}`)
    const { data, error } = await supabase.rpc('sauver_montant_ticket_carburant', {
      p_souhait: t.souhait_id,
      p_vecteur: t.vecteur_id,
      p_slot: t.ticket_slot,
      p_montant: m,
      p_plaque: t.plaque || vehicule.plaque,
    })
    setTicketBusy(null)
    if (error || data?.ok === false) {
      onErr?.(error?.message || data?.error || 'Enregistrement impossible')
      return
    }
    await onChanged?.()
  }

  return (
    <div>
      <SectionTitre>
        Dépenses
        <span style={{ marginLeft: 8, fontWeight: 500, fontSize: 13, color: 'var(--text-muted)' }}>
          total {fmtEuro(total)}
        </span>
      </SectionTitre>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {['carburant', 'reparation', 'autre'].map(k => (
          <Badge key={k} c="#0E4A5A" bg="rgba(27,176,206,.12)">
            {TYPE_DEPENSE.find(t => t.v === k)?.l || k} {fmtEuro(par[k] || 0)}
          </Badge>
        ))}
      </div>

      {lignes.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>Aucune dépense enregistrée.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          {lignes.map(l => (
            <div key={l.id} style={{
              display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap',
              padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, background: '#fff',
            }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 650, fontSize: 13.5 }}>
                  {TYPE_DEPENSE.find(t => t.v === l.type)?.l || l.type}
                  {' · '}{fmtEuro(l.montant)}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {fmtDate(l.date_depense)}
                  {l.libelle ? ` · ${l.libelle}` : ''}
                  {l.souhait_id ? ' · ticket mission' : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {l.document_path && <Btn kind="soft" onClick={() => ouvrir(l)}>Ouvrir</Btn>}
                {peutEcrire && <Btn kind="danger" onClick={() => retirer(l)}>Retirer</Btn>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tickets.some(t => t.montant == null) && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 650, fontSize: 13.5, marginBottom: 8 }}>Tickets mission sans montant</div>
          {tickets.filter(t => t.montant == null).map(t => (
            <TicketMontantLigne
              key={`${t.souhait_id}:${t.ticket_slot}`}
              ticket={t}
              busy={ticketBusy === `${t.souhait_id}:${t.ticket_slot}`}
              peutEcrire={peutEcrire}
              onSave={m => remplirTicket(t, m)}
              onOpen={async () => {
                try {
                  window.open(await signedUrl(t.meta.path, 'mission-photos'), '_blank', 'noopener')
                } catch (e) { onErr?.(e.message) }
              }}
            />
          ))}
        </div>
      )}

      {peutEcrire && (
        <div style={{
          padding: '12px 14px', border: '1.5px dashed var(--border)', borderRadius: 12,
          background: 'var(--bg-alt)',
        }}>
          <div style={{ fontWeight: 650, fontSize: 13.5, marginBottom: 10 }}>Ajouter une dépense / facture</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            <Sel label="Type" value={type} set={setType} options={TYPE_DEPENSE} />
            <F label="Montant (€)" value={montant} set={setMontant} placeholder="125,00" />
            <F label="Date" type="date" value={dateD} set={setDateD} />
            <F label="Libellé" value={libelle} set={setLibelle} placeholder="Garage, pièce…" />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 4 }}>
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 12px', borderRadius: 8, border: '1.5px dashed var(--border)',
              fontSize: 13, fontWeight: 600, color: 'var(--accent)', cursor: 'pointer', background: '#fff',
            }}>
              <input
                type="file"
                accept="image/*,application/pdf"
                style={{ display: 'none' }}
                onChange={e => { setFichier(e.target.files?.[0] || null); e.target.value = '' }}
              />
              {fichier ? fichier.name : 'Joindre facture (opt.)'}
            </label>
            <Btn onClick={ajouter} disabled={busy}>{busy ? '…' : 'Enregistrer'}</Btn>
          </div>
        </div>
      )}
    </div>
  )
}

function TicketMontantLigne({ ticket, busy, peutEcrire, onSave, onOpen }) {
  const [m, setM] = useState('')
  return (
    <div style={{
      display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end',
      padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10,
      background: '#fff', marginBottom: 8,
    }}>
      <div style={{ flex: 1, minWidth: 140 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{ticket.titre}</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          {ticket.ticket_slot === 'ticket_carburant_matin' ? 'Matin' : 'Retour'}
          {ticket.date_souhaitee ? ` · ${fmtDate(ticket.date_souhaitee)}` : ''}
        </div>
      </div>
      <Btn kind="soft" onClick={onOpen}>Voir ticket</Btn>
      {peutEcrire && (
        <>
          <div style={{ width: 110 }}>
            <F label="€" value={m} set={setM} placeholder="82,50" />
          </div>
          <Btn disabled={busy || !m.trim()} onClick={() => onSave(m)} style={{ marginBottom: 10 }}>
            {busy ? '…' : 'OK'}
          </Btn>
        </>
      )}
    </div>
  )
}

function SectionTitre({ children }) {
  return (
    <div style={{ fontWeight: 750, fontSize: 15, color: 'var(--heading)', marginBottom: 12 }}>
      {children}
    </div>
  )
}

function DocLigne({ def, meta, busy, peutEcrire, onUpload, onValidite, onOpen, onRemove, hintValidite }) {
  const [dateV, setDateV] = useState(meta?.date_validite || '')
  useEffect(() => { setDateV(meta?.date_validite || '') }, [meta?.date_validite, meta?.path])
  const st = statutDoc(meta, def.besoinValidite)

  return (
    <div style={{
      padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 12,
      background: '#fff', display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ fontWeight: 650, fontSize: 14 }}>{def.label}</div>
        <Badge c={st.c} bg={st.bg}>{st.t}</Badge>
      </div>
      {meta?.path ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', flex: 1, minWidth: 120 }}>
            {meta.nom || 'Document'}
          </span>
          <Btn kind="soft" onClick={onOpen}>Ouvrir</Btn>
          {peutEcrire && <Btn kind="danger" onClick={onRemove}>Retirer</Btn>}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun fichier déposé.</div>
      )}
      {peutEcrire && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          {def.besoinValidite && (
            <div style={{ flex: '1 1 140px', maxWidth: 220 }}>
              <F
                label={hintValidite || 'Valide jusqu’au'}
                type="date"
                value={dateV}
                set={(v) => {
                  setDateV(v)
                  if (meta?.path) onValidite(v)
                }}
              />
            </div>
          )}
          <label style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '8px 12px', borderRadius: 8, border: '1.5px dashed var(--border)',
            fontSize: 13, fontWeight: 600, color: 'var(--accent)', cursor: 'pointer',
            opacity: busy ? 0.6 : 1, marginBottom: def.besoinValidite ? 10 : 0,
          }}>
            <input
              type="file"
              accept="image/*,application/pdf"
              disabled={busy}
              style={{ display: 'none' }}
              onChange={e => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) onUpload(f, dateV || null)
              }}
            />
            {busy ? 'Envoi…' : (meta?.path ? 'Remplacer le fichier' : 'Déposer PDF / photo')}
          </label>
        </div>
      )}
    </div>
  )
}

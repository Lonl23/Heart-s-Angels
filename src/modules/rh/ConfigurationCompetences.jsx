import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Page, Card, Btn, F, Sel } from '@/components/ui'
import { COMPETENCES_DEFAUT } from '@/lib/competencesReferentiel'

const DETECTIONS = [
  { v: 'qualification', l: 'Qualification (case cochée sur la fiche)' },
  { v: 'champ_rempli', l: 'Afficher si le n° est rempli' },
  { v: 'permis', l: 'Permis (B / C / E)' },
  { v: 'selection', l: 'Sélection médicale' },
]

const CHAMPS_NUMERO = [
  { v: '', l: '—' },
  { v: 'ambulancier.visa_atnup', l: 'ambulancier.visa_atnup (visa ATNUP)' },
  { v: 'ambulancier.badge_112', l: 'ambulancier.badge_112 (n° AMU)' },
  { v: 'infirmier.visa', l: 'infirmier.visa' },
]

const CHAMPS_VALIDITE = [
  { v: '', l: '—' },
  { v: 'ambulancier.atnup_validite', l: 'ambulancier.atnup_validite' },
  { v: 'ambulancier.badge_112_validite', l: 'ambulancier.badge_112_validite' },
  { v: 'infirmier.visa_validite', l: 'infirmier.visa_validite' },
  { v: 'permis.selection_validite', l: 'permis.selection_validite' },
]

const VALEURS_QUALIF = [
  { v: 'ambulancier', l: 'ambulancier' },
  { v: 'secouriste', l: 'secouriste' },
  { v: 'infirmier', l: 'infirmier' },
  { v: 'medecin', l: 'medecin' },
  { v: 'kine', l: 'kine' },
  { v: 'psychologue', l: 'psychologue' },
  { v: 'chauffeur', l: 'chauffeur' },
]

const VALEURS_PERMIS = [
  { v: 'B', l: 'B — voiture' },
  { v: 'C', l: 'C — poids lourd' },
  { v: 'E', l: 'E — remorque' },
]

function vide() {
  return {
    cle: '',
    categorie: '',
    libelle: '',
    besoin_numero: false,
    label_numero: '',
    detection: 'qualification',
    valeur: '',
    champ_numero: '',
    champ_validite: '',
    ordre: 0,
    actif: true,
  }
}

export function CompetencesEditor() {
  const [rows, setRows] = useState([])
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data, error } = await supabase
      .from('competences_referentiel')
      .select('*')
      .order('ordre')
    if (error) {
      setErr(error.message)
      setRows(COMPETENCES_DEFAUT.map((r, i) => ({ ...r, id: `local-${i}` })))
      return
    }
    setErr('')
    setRows(data || [])
  }

  useEffect(() => { load() }, [])

  async function sauver() {
    const row = {
      cle: (edit.cle || '').trim().toLowerCase().replace(/\s+/g, '_'),
      categorie: (edit.categorie || '').trim(),
      libelle: (edit.libelle || '').trim(),
      besoin_numero: !!edit.besoin_numero,
      label_numero: edit.besoin_numero ? (edit.label_numero || '').trim() : '',
      detection: edit.detection || 'qualification',
      valeur: (edit.valeur || '').trim(),
      champ_numero: edit.besoin_numero || edit.detection === 'champ_rempli'
        ? (edit.champ_numero || '').trim()
        : '',
      champ_validite: (edit.champ_validite || '').trim(),
      ordre: Number(edit.ordre) || 0,
      actif: edit.actif !== false,
      updated_at: new Date().toISOString(),
    }
    if (!row.cle || !row.categorie || !row.libelle) {
      setErr('Clé, catégorie et compétence sont obligatoires.')
      return
    }
    if (row.detection === 'qualification' && !row.valeur) {
      setErr('Indiquez la qualification liée.')
      return
    }
    if (row.detection === 'permis' && !row.valeur) {
      setErr('Indiquez le type de permis (B, C ou E).')
      return
    }
    if ((row.besoin_numero || row.detection === 'champ_rempli') && !row.champ_numero) {
      setErr('Choisissez le champ fiche pour le n° de badge / visa.')
      return
    }
    setBusy(true)
    setErr('')
    const q = edit.id && !String(edit.id).startsWith('local-')
      ? supabase.from('competences_referentiel').update(row).eq('id', edit.id)
      : supabase.from('competences_referentiel').insert(row)
    const { error } = await q
    setBusy(false)
    if (error) { setErr(error.message); return }
    setEdit(null)
    load()
  }

  async function supprimer(id) {
    if (!id || String(id).startsWith('local-')) return
    setBusy(true)
    const { error } = await supabase.from('competences_referentiel').delete().eq('id', id)
    setBusy(false)
    if (error) { setErr(error.message); return }
    if (edit?.id === id) setEdit(null)
    load()
  }

  return (
    <div style={{ marginTop: 14 }}>
      <p style={{ color: 'var(--text-muted)', marginTop: 0, maxWidth: 720 }}>
        Catégorie (ex. Secourisme) et compétence (ex. ATNUP, AMU, Infirmiers, Secouriste)
        affichées sur la fiche, avec n° de badge / visa optionnel.
      </p>
      {err && <div style={{ color: '#A32D2D', marginBottom: 10 }}>{err}</div>}
      <Btn
        onClick={() => setEdit({ ...vide(), ordre: ((rows[rows.length - 1]?.ordre || 0) + 10) })}
        style={{ marginBottom: 12 }}
      >
        + Ajouter
      </Btn>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map(r => (
          <div
            key={r.id || r.cle}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 10,
              alignItems: 'center',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '8px 12px',
              background: 'var(--card)',
              opacity: r.actif === false ? 0.55 : 1,
            }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>{r.libelle}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {[
                  r.categorie,
                  r.besoin_numero
                    ? `n° ${r.label_numero || 'badge/visa'} requis`
                    : 'sans n°',
                  r.actif === false ? 'inactif' : null,
                ].filter(Boolean).join(' · ')}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <Btn kind="soft" style={{ padding: '4px 8px' }} onClick={() => setEdit({ ...r })}>Modifier</Btn>
              {r.id && !String(r.id).startsWith('local-') && (
                <Btn kind="danger" style={{ padding: '4px 8px' }} disabled={busy} onClick={() => supprimer(r.id)}>Retirer</Btn>
              )}
            </div>
          </div>
        ))}
      </div>

      {edit && (
        <Card style={{ marginTop: 14, maxWidth: 640 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
            <F
              label="Clé technique"
              value={edit.cle || ''}
              set={v => setEdit(s => ({ ...s, cle: v }))}
              disabled={!!(edit.id && !String(edit.id).startsWith('local-'))}
            />
            <F label="Ordre" type="number" value={String(edit.ordre ?? 0)} set={v => setEdit(s => ({ ...s, ordre: v }))} />
            <F label="Catégorie" value={edit.categorie || ''} set={v => setEdit(s => ({ ...s, categorie: v }))} />
            <F label="Compétence" value={edit.libelle || ''} set={v => setEdit(s => ({ ...s, libelle: v }))} />
          </div>

          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0 6px' }}>
            <input
              type="checkbox"
              checked={!!edit.besoin_numero}
              onChange={e => setEdit(s => ({ ...s, besoin_numero: e.target.checked }))}
            />
            N° de badge / visa requis (affiché sur la fiche)
          </label>

          {edit.besoin_numero && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
              <F
                label="Libellé du n° (ex. visa, badge)"
                value={edit.label_numero || ''}
                set={v => setEdit(s => ({ ...s, label_numero: v }))}
              />
              <Sel
                label="Champ fiche — numéro"
                value={edit.champ_numero || ''}
                set={v => setEdit(s => ({ ...s, champ_numero: v }))}
                options={CHAMPS_NUMERO}
              />
            </div>
          )}

          <Sel
            label="Détection sur la fiche"
            value={edit.detection || 'qualification'}
            set={v => setEdit(s => ({ ...s, detection: v, valeur: '' }))}
            options={DETECTIONS}
          />

          {edit.detection === 'qualification' && (
            <Sel
              label="Qualification liée"
              value={edit.valeur || ''}
              set={v => setEdit(s => ({ ...s, valeur: v }))}
              options={[{ v: '', l: '—' }, ...VALEURS_QUALIF]}
            />
          )}
          {edit.detection === 'permis' && (
            <Sel
              label="Type de permis"
              value={edit.valeur || ''}
              set={v => setEdit(s => ({ ...s, valeur: v }))}
              options={[{ v: '', l: '—' }, ...VALEURS_PERMIS]}
            />
          )}
          {edit.detection === 'champ_rempli' && !edit.besoin_numero && (
            <Sel
              label="Champ fiche — numéro"
              value={edit.champ_numero || ''}
              set={v => setEdit(s => ({ ...s, champ_numero: v }))}
              options={CHAMPS_NUMERO}
            />
          )}

          <Sel
            label="Champ fiche — validité (optionnel)"
            value={edit.champ_validite || ''}
            set={v => setEdit(s => ({ ...s, champ_validite: v }))}
            options={CHAMPS_VALIDITE}
          />

          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
            <input
              type="checkbox"
              checked={edit.actif !== false}
              onChange={e => setEdit(s => ({ ...s, actif: e.target.checked }))}
            />
            Active
          </label>

          <div style={{ display: 'flex', gap: 8 }}>
            <Btn onClick={sauver} disabled={busy}>Enregistrer</Btn>
            <Btn kind="soft" onClick={() => setEdit(null)}>Annuler</Btn>
          </div>
        </Card>
      )}
    </div>
  )
}

export default function ConfigurationCompetences() {
  return (
    <Page title="Configuration compétences" subtitle="Gestion RH — catégories et compétences de la fiche volontaire">
      <CompetencesEditor />
    </Page>
  )
}

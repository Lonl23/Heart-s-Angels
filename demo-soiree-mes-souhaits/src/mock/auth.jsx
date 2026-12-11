import { createContext, useContext, useMemo } from 'react'
import { DEMO_PROFILE, DEMO_USER } from './camille'

const AuthCtx = createContext(null)

export function DemoAuthProvider({ children }) {
  const value = useMemo(() => ({
    loading: false,
    session: { user: DEMO_USER },
    user: DEMO_USER,
    profile: DEMO_PROFILE,
    role: 'volontaire',
    reload: () => {},
    signOut: async () => {},
    accesTotal: () => false,
    estMedical: () => true,
    estInformatique: () => false,
    peutGererFiches: () => false,
    peutGererDefraiements: () => false,
    peutSupprimerNoteFrais: () => false,
    peutGererHelpdesk: () => false,
    peutPersonnaliser: () => false,
    moduleEnMaintenance: () => false,
    messageMaintenance: () => null,
    peutGererApp: () => false,
    modulesMaintenance: {},
  }), [])
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('DemoAuthProvider manquant')
  return v
}

/** Stubs — importés via Souhaits.jsx (stInfo) même si la démo n’affiche pas la préparation. */
export function aMotifPreparationSession() {
  return null
}
export function poserMotifPreparationSession() {}

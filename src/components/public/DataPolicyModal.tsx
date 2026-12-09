import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { ResponsiveModal } from '../ui/DataTableUI';

export function DataPolicyModal({
  open,
  onClose,
  contactEmail,
}: {
  open: boolean;
  onClose: () => void;
  contactEmail?: string;
}) {
  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Política de Tratamiento de Datos Personales"
      subtitle="Ley Estatutaria 1581 de 2012 y Decreto 1377 de 2013 · CMJ Flandes, Tolima"
      maxWidthClass="sm:max-w-2xl"
    >
      <div className="space-y-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">
              Compromiso de privacidad y transparencia juvenil
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              El Consejo Municipal de Juventudes de Flandes (Tolima) protege la privacidad de los jóvenes, ciudadanos y consejeros en cumplimiento estricto de la Ley 1581 de 2012.
            </p>
          </div>
        </div>

        <section className="space-y-1.5">
          <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
            1. Finalidad del tratamiento
          </h4>
          <p>
            Los datos registrados en el buzón ciudadano, encuestas, propuestas juveniles, voluntariado y canal de consejeros se utilizan exclusivamente para gestionar solicitudes, expedir constancias de participación, responder peticiones y coordinar actividades del CMJ en Flandes.
          </p>
        </section>

        <section className="space-y-1.5">
          <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
            2. Aislamiento de datos públicos y sensibles
          </h4>
          <p>
            El directorio público del portal nunca expone números de documento, teléfonos privados, direcciones ni correos personales sin autorización. Las respuestas a encuestas ciudadanas y mensajes privados se restringen únicamente a los roles autorizados por la Mesa Directiva.
          </p>
        </section>

        <section className="space-y-1.5">
          <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
            3. Derechos del titular (ARCO)
          </h4>
          <p>
            En cualquier momento puedes conocer, actualizar, rectificar o solicitar la supresión o anonimización de tus datos personales escribiendo al buzón oficial del portal o al correo institucional{' '}
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {contactEmail || 'contacto@cmjflandes.gov.co'}
            </span>
            .
          </p>
        </section>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cmj-btn-primary"
          >
            Entendido
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}

import React, { useState } from 'react';
import { BookOpenCheck, CheckCircle2, HelpCircle, Scale, X, XCircle } from 'lucide-react';

interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const CMJ_QUIZ: QuizQuestion[] = [
  {
    id: 'q1',
    question: '¿Entre qué edades pueden votar y ser elegidos los jóvenes al CMJ en Colombia?',
    options: ['Entre 18 y 30 años', 'Entre 14 y 28 años', 'Solo estudiantes universitarios'],
    correctIndex: 1,
    explanation:
      'La Ley Estatutaria de Ciudadanía Juvenil (Ley 1622 de 2013 / Ley 1885 de 2018) define a la población joven entre los 14 y 28 años.',
  },
  {
    id: 'q2',
    question: '¿Cuál es una función real del Consejo Municipal de Juventudes de Flandes?',
    options: [
      'Contratar obras públicas y manejar chequera propia',
      'Concertar agenda juvenil con la Alcaldía y ejercer control social',
      'Nombrar rectores de colegios municipales',
    ],
    correctIndex: 1,
    explanation:
      'El CMJ es autónomo para concertar políticas de juventud, presentar propuestas ante el Concejo y hacer veeduría pública, sin ejecutar presupuesto propio.',
  },
  {
    id: 'q3',
    question: '¿Cómo puedes llevar una idea de tu barrio o vereda ante el CMJ Flandes?',
    options: [
      'Usando el Banco de Ideas Juveniles o el Mapa Territorial del portal',
      'Solo esperando una elección cada 4 años',
      'Pagando una estampilla en notaría',
    ],
    correctIndex: 0,
    explanation:
      'Cualquier joven o colectivo puede publicar su iniciativa directamente en el Banco de Ideas o en el Mapa Territorial y sumar apoyos.',
  },
  {
    id: 'q4',
    question: '¿Cómo garantiza este portal que un acta oficial publicada no fue alterada?',
    options: [
      'Con firma visual en Word sin registro',
      'Con firmas digitales por cargo, consecutivo y código criptográfico SHA-256',
      'No es posible verificarla en línea',
    ],
    correctIndex: 1,
    explanation:
      'Cada acta oficial cuenta con sello institucional, hash SHA-256 único y verificador público en tiempo real.',
  },
  {
    id: 'q5',
    question: '¿Qué pasa si propones una idea o reportas en el mapa de Flandes estando sin datos o internet?',
    options: [
      'Se pierde todo el formulario',
      'Queda guardado en la cola local y se sincroniza automáticamente al volver la señal',
      'Debes llamar por teléfono fijo',
    ],
    correctIndex: 1,
    explanation:
      'El portal incluye Modo Offline Lite: guarda tus envíos en el dispositivo y los sincroniza apenas recuperas conexión.',
  },
];

export function UnderstandCmjGuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'guia' | 'quiz'>('guia');
  const [answers, setAnswers] = useState<Record<string, number>>({});

  if (!open) return null;

  const answeredCount = Object.keys(answers).length;
  const correctCount = CMJ_QUIZ.filter((q) => answers[q.id] === q.correctIndex).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guía interactiva: Entiende el CMJ de Flandes"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5 shadow-2xl my-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Scale className="h-4 w-4" />
              Pedagogía Ciudadana · Ley 1622 y Ley 1885
            </p>
            <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Entiende el CMJ de Flandes en 2 minutos
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => setTab('guia')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-bold cursor-pointer ${
              tab === 'guia'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <BookOpenCheck className="h-4 w-4" />
            Lo que SÍ y NO hace el CMJ
          </button>
          <button
            type="button"
            onClick={() => setTab('quiz')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-bold cursor-pointer ${
              tab === 'quiz'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
            Quiz rápido ({answeredCount}/{CMJ_QUIZ.length})
          </button>
        </div>

        {tab === 'guia' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-3">
              <h4 className="font-display text-base font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                Lo que SÍ hace el CMJ
              </h4>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 list-disc pl-4">
                <li>
                  Representa a jóvenes entre <strong>14 y 28 años</strong> de barrios, veredas, procesos organizativos y partidos.
                </li>
                <li>
                  Presenta proyectos de agenda juvenil ante la <strong>Alcaldía y el Concejo Municipal de Flandes</strong>.
                </li>
                <li>
                  Realiza <strong>veeduría y control social</strong> a los recursos e inversión destinada a la juventud.
                </li>
                <li>
                  Articula becas, empleo, deporte, cultura, salud mental y voluntariado comunitario.
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 p-5 space-y-3">
              <h4 className="font-display text-base font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <XCircle className="h-5 w-5 text-amber-700 dark:text-amber-400" />
                Lo que NO hace el CMJ
              </h4>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 list-disc pl-4">
                <li>
                  <strong>No maneja chequera ni presupuesto propio</strong> ni firma contratos estatales directamente.
                </li>
                <li>
                  <strong>No entrega auxilios económicos personales</strong> sin convocatoria pública oficial.
                </li>
                <li>
                  <strong>No reemplaza a la Policía, Comisarías ni Inspecciones</strong> en trámites sancionatorios.
                </li>
                <li>
                  <strong>No trabaja a puerta cerrada:</strong> todas sus sesiones aprobadas, actas y votaciones son verificables.
                </li>
              </ul>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 flex items-center justify-between text-xs font-bold">
              <span className="text-slate-700 dark:text-slate-200">
                Puntaje actual: {correctCount} de {CMJ_QUIZ.length} aciertos
              </span>
              {answeredCount > 0 && (
                <button
                  type="button"
                  onClick={() => setAnswers({})}
                  className="text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Reiniciar quiz
                </button>
              )}
            </div>

            <div className="space-y-4">
              {CMJ_QUIZ.map((q, idx) => {
                const chosen = answers[q.id];
                const isAnswered = chosen !== undefined;
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {idx + 1}. {q.question}
                    </p>
                    <div className="space-y-1.5">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        const isCorrect = q.correctIndex === optIdx;
                        let style =
                          'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200';
                        if (isAnswered) {
                          if (isCorrect) {
                            style =
                              'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200';
                          } else if (selected) {
                            style =
                              'border-rose-400 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200';
                          }
                        }
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                            className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {isAnswered && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/50 rounded-xl px-3 py-2">
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

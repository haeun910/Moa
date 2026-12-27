import { useRef, useState } from 'react';
import { X, FileUp, CheckCircle2, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { exportAllUserData, insertBackupRows } from '../lib/db';
import { getOutboxState, pendingFor } from '../lib/outbox';
import { reportError } from '../lib/monitoring';
import {
  buildImportPlan, BackupError, BACKUP_ERROR_MESSAGES, IMPORT_TABLES, IMPORT_LABELS, MAX_BACKUP_BYTES, type ImportPlan,
} from '../lib/backupImport';

type Step =
  | { kind: 'pick' }
  | { kind: 'reading' }
  | { kind: 'preview'; plan: ImportPlan; fileName: string }
  | { kind: 'running'; plan: ImportPlan; done: number }
  | { kind: 'done'; added: number; stopped: boolean };

function saveErrorMessage(err: unknown): string {
  const message = err && typeof err === 'object' ? String((err as { message?: unknown }).message ?? '') : '';
  if (message.includes('moa_row_limit')) return '한 계정에 담을 수 있는 개수를 넘어서 일부만 가져왔어요. 필요 없는 항목을 지운 뒤 같은 파일로 다시 가져오면 나머지만 들어가요.';
  return '가져오는 중에 문제가 생겨 일부만 들어갔을 수 있어요. 같은 파일로 다시 가져오면 빠진 것만 들어가요.';
}

// 설정 > 데이터 가져오기: 내보낸 백업 파일에서 지금 계정에 없는 항목만 추가 (있는 항목은 덮어쓰지 않음)
export default function ImportBackupModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { reloadAll } = useApp();
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = step.kind === 'reading' || step.kind === 'running';
  useEscapeKey(onClose, !busy);

  // 보내지 못한 변경이 남아 있으면 순서가 꼬이므로(오프라인 보관함이 뒤에 쌓음) 연결된 상태에서만 가져옴
  function notReady(): string | null {
    if (!getOutboxState().online) return '인터넷에 연결된 상태에서만 가져올 수 있어요.';
    if (pendingFor(user?.id ?? null) > 0) return '아직 저장 중인 변경이 있어요. 잠시 뒤에 다시 시도해 주세요.';
    return null;
  }

  async function handleFile(file: File | undefined) {
    if (!file || !user) return;
    setError('');
    if (file.size > MAX_BACKUP_BYTES) { setError(BACKUP_ERROR_MESSAGES['too-big']); return; }
    const blocked = notReady();
    if (blocked) { setError(blocked); return; }
    setStep({ kind: 'reading' });
    try {
      const [raw, current] = await Promise.all([file.text(), exportAllUserData(user.id)]);
      const plan = await buildImportPlan(raw, user.id, current);
      setStep({ kind: 'preview', plan, fileName: file.name });
    } catch (err) {
      if (err instanceof BackupError) setError(BACKUP_ERROR_MESSAGES[err.code]);
      else {
        reportError(err, 'import read');
        setError('지금 계정의 데이터를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      setStep({ kind: 'pick' });
    }
  }

  async function handleImport(plan: ImportPlan) {
    if (!user) return;
    const blocked = notReady();
    if (blocked) { setError(blocked); return; }
    setError('');
    let done = 0;
    let added = 0;
    let stopped = false;
    setStep({ kind: 'running', plan, done });
    // 중간에 연결이 끊기면 멈춤 (끊긴 뒤의 요청은 오프라인 보관함에 쌓였다가 나중에 들어감)
    const shouldStop = () => {
      if (!getOutboxState().online || pendingFor(user.id) > 0) stopped = true;
      return stopped;
    };
    try {
      for (const table of IMPORT_TABLES) {
        if (shouldStop()) break;
        added += await insertBackupRows(table, plan.rows[table], n => {
          done += n;
          setStep({ kind: 'running', plan, done });
        }, shouldStop);
      }
      shouldStop();
    } catch (err) {
      reportError(err, 'import save');
      setError(saveErrorMessage(err));
      stopped = true;
    }
    reloadAll();
    setStep({ kind: 'done', added, stopped });
  }

  function handleBackdrop(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget && !busy) onClose();
  }

  const primaryBtn = 'w-full py-2.5 rounded-lg bg-leaf-600 hover:bg-leaf-700 text-white text-sm font-semibold transition-colors disabled:opacity-50';
  const secondaryBtn = 'w-full py-2.5 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-sm font-medium transition-colors';

  return (
    <div className="modal-overlay" onClick={handleBackdrop}>
      <div role="dialog" aria-modal="true" aria-label="데이터 가져오기" className="modal-panel max-w-sm">
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">데이터 가져오기</h2>
          <button onClick={onClose} disabled={busy} aria-label="닫기"
            className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors disabled:opacity-40">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {(step.kind === 'pick' || step.kind === 'reading') && (
            <>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                "데이터 내보내기"로 받은 백업 파일에서 <strong className="font-semibold text-gray-900 dark:text-gray-100">지금 계정에 없는 항목만</strong> 추가해요.
                이미 있는 항목은 바꾸지 않고, 설정은 가져오지 않아요.
              </p>
              <input ref={inputRef} type="file" accept=".json,application/json" className="hidden" aria-label="백업 파일"
                onChange={e => { void handleFile(e.target.files?.[0]); e.target.value = ''; }} />
              <button onClick={() => inputRef.current?.click()} disabled={step.kind === 'reading'} className={`${primaryBtn} flex items-center justify-center gap-2`}>
                <FileUp size={16} />
                {step.kind === 'reading' ? '파일을 확인하는 중...' : '백업 파일 고르기'}
              </button>
            </>
          )}

          {step.kind === 'preview' && (
            <>
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 break-all">{step.fileName}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {step.plan.exportedAt ? `${format(new Date(step.plan.exportedAt), 'yyyy.M.d HH:mm')}에 내보낸 백업` : '내보낸 때를 알 수 없는 백업'}
                  {step.plan.fromOtherAccount && ' (다른 계정에서 내보낸 파일)'}
                </p>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 dark:text-gray-400">
                    <th scope="col" className="text-left font-medium pb-1.5">종류</th>
                    <th scope="col" className="text-right font-medium pb-1.5">추가</th>
                    <th scope="col" className="text-right font-medium pb-1.5">이미 있음</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {IMPORT_TABLES.filter(t => step.plan.counts[t].inFile > 0).map(t => (
                    <tr key={t} className="border-t border-gray-100 dark:border-gray-800">
                      <th scope="row" className="text-left font-normal py-1.5 text-gray-700 dark:text-gray-300">{IMPORT_LABELS[t]}</th>
                      <td className={`text-right py-1.5 ${step.plan.counts[t].add > 0 ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'}`}>{step.plan.counts[t].add}</td>
                      <td className="text-right py-1.5 text-gray-500 dark:text-gray-400">{step.plan.counts[t].existing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {IMPORT_TABLES.some(t => step.plan.counts[t].invalid > 0) && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  형식이 맞지 않는 {IMPORT_TABLES.reduce((n, t) => n + step.plan.counts[t].invalid, 0)}개는 건너뛰어요.
                </p>
              )}
              {step.plan.totalToAdd === 0 ? (
                <>
                  <p className="text-sm text-gray-600 dark:text-gray-300">추가할 항목이 없어요. 이 백업의 내용은 이미 모두 있어요.</p>
                  <button onClick={onClose} className={secondaryBtn}>닫기</button>
                </>
              ) : (
                <div className="flex gap-2">
                  <button onClick={() => { setError(''); setStep({ kind: 'pick' }); }} className={secondaryBtn}>다른 파일</button>
                  <button onClick={() => void handleImport(step.plan)} className={primaryBtn}>{step.plan.totalToAdd}개 가져오기</button>
                </div>
              )}
            </>
          )}

          {step.kind === 'running' && (
            <div className="py-2" role="status" aria-live="polite">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2">가져오는 중... {step.done} / {step.plan.totalToAdd}</p>
              <div className="h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                <div className="h-full bg-leaf-500 transition-[width]" style={{ width: `${Math.round((step.done / Math.max(1, step.plan.totalToAdd)) * 100)}%` }} />
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">끝날 때까지 이 창을 닫지 말아 주세요.</p>
            </div>
          )}

          {step.kind === 'done' && (
            <div className="text-center py-2">
              {step.stopped
                ? <AlertTriangle size={28} className="mx-auto text-amber-500 mb-2" />
                : <CheckCircle2 size={28} className="mx-auto text-leaf-600 mb-2" />}
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1">
                {step.stopped ? `${step.added}개까지 가져오고 멈췄어요` : `${step.added}개를 가져왔어요`}
              </p>
              {step.stopped && !error && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">연결이 끊겼어요. 다시 연결된 뒤 같은 파일로 가져오면 나머지만 들어가요.</p>
              )}
              <button onClick={onClose} className={`${primaryBtn} mt-3`}>확인</button>
            </div>
          )}

          {error && <p role="alert" className="text-13px text-red-600 dark:text-red-400 leading-relaxed">{error}</p>}
        </div>
      </div>
    </div>
  );
}

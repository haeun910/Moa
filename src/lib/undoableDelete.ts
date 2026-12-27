import { cancelDelete, scheduleDelete } from './pendingDelete';
import type { PendingKind } from './pendingDelete';
import { dismissToast, showToast } from './toast';

const UNDO_MS = 5000;

export function shortTitle(title: string, max = 14): string {
  return title.length > max ? `${title.slice(0, max)}…` : title;
}

// 한 번 눌러 지우는 삭제를 5초 동안 되돌릴 수 있게 함: 화면에서는 바로 사라지고, "되돌리기"를 누르면 그대로 돌아옴.
// run은 실제 삭제 (5초 뒤, 또는 앱을 떠나는 순간에 실행)
export function deleteWithUndo(kind: PendingKind, id: string, title: string, run: () => void | Promise<unknown>) {
  // 앱을 떠나며 바로 지워지면 되돌리기 알림도 같이 닫음 (남겨 두면 눌러도 아무 일이 없는 버튼이 됨)
  let toastId: number | null = null;
  scheduleDelete(id, () => {
    if (toastId !== null) dismissToast(toastId);
    return run();
  }, UNDO_MS, kind);
  toastId = showToast(`'${shortTitle(title)}'을(를) 삭제했어요`, 'info', UNDO_MS, {
    label: '되돌리기',
    onClick: () => { if (!cancelDelete(id)) showToast('이미 삭제되어 되돌릴 수 없어요', 'info'); },
  });
}

import { deleteAccount } from '@/api/auth';
import { errorMessage } from '@/api/client';
import { socket, SOCKET_URL } from '@/realtime/socket';
import { useSession } from '@/store/session';
import { confirmAction, showErrorPopup, showInfo } from '@/utils/alert';
import { resetTo } from '@/utils/nav';

/**
 * "مسح الحساب" for customers and couriers: confirm → DELETE /auth/me (soft delete on the server: the account is
 * switched off, nothing removed, support can bring it back) → signed out → login.
 * The socket is stopped first so the server closing it doesn't pop up "انتهت جلستك"; if the server refuses
 * (an order still running, a courier's debt…) it starts again and the account stays as it is.
 */
export function confirmDeleteAccount() {
  confirmAction('مسح الحساب', 'حسابك هيتقفل ومش هتقدر تدخل بيه تاني، ولو حبيت ترجّعه كلّم الدعم.', 'امسح حسابي', async () => {
    const token = useSession.getState().token;
    socket.stop();
    try {
      await deleteAccount();
    } catch (e) {
      if (token) socket.start(SOCKET_URL, token);
      showErrorPopup(errorMessage(e), 'مش هينفع نمسح الحساب دلوقتي');
      return;
    }
    await useSession.getState().signOut();
    resetTo('/login');
    showInfo('الحساب اتمسح', 'اتقفل حسابك. لو حبيت ترجّعه كلّم الدعم');
  });
}

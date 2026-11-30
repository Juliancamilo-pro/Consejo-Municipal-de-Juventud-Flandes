import React, { useCallback, useMemo, useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  ChatAttachment,
  Commission,
  PublicCouncilor,
  RoleLabel,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { CouncilorProfileModal } from '../public/CouncilorProfileModal';
import { ConfirmDialog, ResponsiveModal } from '../ui/DataTableUI';
import { CitizenAdminModule } from './CitizenAdminModule';
import { ChatSidebar } from './chat/ChatSidebar';
import { ConversationView } from './chat/ConversationView';
import { MediaViewer } from './chat/MediaViewer';
import { ReportChatModal } from './chat/MessageActionModals';
import { NewChatModal } from './chat/NewChatModal';
import { NewGroupModal } from './chat/NewGroupModal';
import { RoomInfoPanel } from './chat/RoomInfoPanel';
import { ViewOnceModal } from './chat/ViewOnceModal';
import { useChatController } from './chat/useChatController';

export function ChatModule({
  uid,
  roleLabel = 'Consejero',
  canModerate,
  publicCouncilors = [],
  commissions = [],
  initialRoomId,
  onClearInitialRoom,
  onUnreadTotalChange,
}: {
  uid: string;
  roleLabel?: RoleLabel;
  canModerate: boolean;
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  initialRoomId?: string | null;
  onClearInitialRoom?: () => void;
  onUnreadTotalChange?: (total: number) => void;
}) {
  const { showToast } = useToast();
  const isLeadership = ['Presidente', 'Vicepresidente', 'Secretario'].includes(roleLabel);

  const chat = useChatController({
    uid,
    roleLabel,
    publicCouncilors,
    initialRoomId,
    onClearInitialRoom,
    onUnreadTotalChange,
  });

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [roomReportOpen, setRoomReportOpen] = useState(false);
  const [citizenAdminOpen, setCitizenAdminOpen] = useState(false);
  const [profileTargetUid, setProfileTargetUid] = useState<string | null>(null);
  const [pendingAttachmentDelete, setPendingAttachmentDelete] = useState<{
    messageId: string;
    attachment: ChatAttachment;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const [deletingAttachmentBusy, setDeletingAttachmentBusy] = useState(false);

  const requestConfirmDeleteAttachment = useCallback(
    (messageId: string, attachment: ChatAttachment): Promise<boolean> => {
      return new Promise((resolve) => {
        setPendingAttachmentDelete({ messageId, attachment, resolve });
      });
    },
    []
  );

  const profileTargetCouncilor = useMemo<PublicCouncilor | null>(() => {
    if (!profileTargetUid) return null;
    const fromPublic = publicCouncilors.find((c) => c.uid === profileTargetUid);
    if (fromPublic) return fromPublic;

    const fromMember = chat.members.find((m) => m.uid === profileTargetUid);
    if (fromMember) {
      return {
        id: fromMember.uid,
        uid: fromMember.uid,
        fullName: fromMember.fullName,
        roleLabel: fromMember.roleLabel,
        commissionId: fromMember.commissionId,
        commissionName: fromMember.commissionName,
        photoUrl: fromMember.photoUrl,
        photoThumbUrl: fromMember.thumbUrl,
        active: true,
        verificado: fromMember.verificado,
      };
    }

    const fromRoomOther = chat.rooms.find(
      (r) => r.otherMember?.uid === profileTargetUid
    )?.otherMember;
    if (fromRoomOther) {
      return {
        id: fromRoomOther.uid,
        uid: fromRoomOther.uid,
        fullName: fromRoomOther.fullName,
        roleLabel: fromRoomOther.roleLabel,
        commissionId: fromRoomOther.commissionId,
        commissionName: fromRoomOther.commissionName,
        photoUrl: fromRoomOther.photoUrl,
        photoThumbUrl: fromRoomOther.thumbUrl,
        active: true,
        verificado: fromRoomOther.verificado,
      };
    }

    const fromMsg = chat.messages.find((m) => m.senderUid === profileTargetUid);
    if (
      fromMsg &&
      fromMsg.senderType !== 'citizen' &&
      fromMsg.senderRoleLabel !== 'Ciudadano'
    ) {
      return {
        id: fromMsg.senderUid,
        uid: fromMsg.senderUid,
        fullName: fromMsg.senderName,
        roleLabel: fromMsg.senderRoleLabel as RoleLabel,
        commissionId: '',
        commissionName: fromMsg.senderCommissionName || '',
        photoUrl: fromMsg.senderPhotoUrl,
        photoThumbUrl: fromMsg.senderThumbUrl,
        active: true,
        verificado: fromMsg.senderVerificado,
      };
    }

    return null;
  }, [profileTargetUid, publicCouncilors, chat.members, chat.rooms, chat.messages]);

  const directOtherUid =
    chat.selectedRoom?.type === 'direct' ? chat.selectedRoom.otherMember?.uid || '' : '';
  const isDirectBlockedByMe = Boolean(directOtherUid && chat.blockedByMe.includes(directOtherUid));
  const isDirectBlockedMe = Boolean(directOtherUid && chat.blockedMe.includes(directOtherUid));

  const handleBackMobile = useCallback(() => chat.setSelectedRoomId(null), [chat.setSelectedRoomId]);
  const handleToggleInfo = useCallback(
    () => chat.setInfoOpen((v) => !v),
    [chat.setInfoOpen]
  );
  const handleCopySuccess = useCallback(
    () => showToast('Texto copiado al portapapeles', 'info'),
    [showToast]
  );
  const handleErrorToast = useCallback((msg: string) => showToast(msg, 'error'), [showToast]);

  return (
    <div className="cmj-card overflow-hidden h-[calc(100dvh-9.5rem)] lg:h-[calc(100dvh-7.5rem)] min-h-[480px] flex relative">
      {/* Sidebar */}
      <div
        className={`${
          chat.selectedRoom ? 'hidden lg:block' : 'block w-full'
        } lg:w-80 shrink-0 h-full`}
      >
        {chat.loadingRooms && chat.rooms.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : (
          <ChatSidebar
            rooms={chat.rooms}
            selectedRoomId={chat.selectedRoomId}
            draftsByRoom={chat.draftsByRoom}
            onSelectRoom={(roomId) => chat.setSelectedRoomId(roomId)}
            onJumpToRoomMessage={(roomId, msgId) => {
              if (roomId === chat.selectedRoomId) {
                const el = document.getElementById(`chat-msg-${msgId}`);
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else {
                chat.setPendingJumpMsgId(msgId);
                chat.setSelectedRoomId(roomId);
              }
            }}
            onOpenNewChat={() => setNewChatOpen(true)}
            onOpenNewGroup={() => setNewGroupOpen(true)}
            onTogglePinRoom={chat.handleTogglePinRoom}
            onToggleArchiveRoom={chat.handleToggleArchiveRoom}
            onToggleMuteRoom={(r) =>
              chat.handleMuteDuration(r, r.muted ? 'off' : 'forever')
            }
            onMarkRoomUnread={chat.handleMarkRoomUnread}
            onClearRoomChat={(r) => chat.handleClearRoomChat(r.id)}
            isLeadership={isLeadership}
            onOpenCitizenAdmin={() => setCitizenAdminOpen(true)}
          />
        )}
      </div>

      {/* Área central */}
      {chat.selectedRoom ? (
        <div className="flex-1 flex min-w-0 h-full">
          <div className={`${chat.infoOpen ? 'hidden lg:flex' : 'flex'} flex-1 min-w-0 h-full`}>
            <ConversationView
              room={chat.selectedRoom}
              rooms={chat.rooms}
              myUid={uid}
              canModerateGlobal={canModerate}
              messages={chat.displayMessages}
              members={chat.members}
              pins={chat.pins}
              typingUsers={chat.typingUsers}
              otherLastReadAt={chat.otherLastReadAt}
              hasMore={chat.hasMore}
              loadingMessages={chat.loadingMessages}
              loadingMore={chat.loadingMore}
              infoOpen={chat.infoOpen}
              soundEnabled={chat.soundEnabled}
              blockedByMe={isDirectBlockedByMe}
              blockedMe={isDirectBlockedMe}
              onToggleSound={chat.handleToggleSound}
              onUnblockUser={
                directOtherUid
                  ? () => chat.handleToggleBlockUser(directOtherUid, false)
                  : undefined
              }
              onBackMobile={handleBackMobile}
              onToggleInfo={handleToggleInfo}
              onToggleMute={() =>
                chat.handleMuteDuration(
                  chat.selectedRoom!,
                  chat.selectedRoom!.muted ? 'off' : 'forever'
                )
              }
              onLoadOlder={chat.handleLoadOlder}
              onSendMessage={chat.handleSendMessage}
              onEditMessage={chat.handleEditMessage}
              onDeleteMessage={chat.handleDeleteMessage}
              onDeleteAttachment={async (messageId, attachmentId) => {
                await chat.handleDeleteAttachment(messageId, attachmentId);
              }}
              onForwardMessage={chat.handleForwardMessage}
              onToggleReaction={chat.handleToggleReaction}
              onTogglePin={chat.handleTogglePin}
              onToggleStar={chat.handleToggleStar}
              onVotePoll={chat.handleVotePoll}
              onClosePoll={chat.handleClosePoll}
              onOpenDirectChat={chat.handleCreateDirectChat}
              onReportChat={chat.handleReportChat}
              onRetryOffline={chat.handleRetryOffline}
              onDraftChange={chat.handleDraftChange}
              onViewProfile={setProfileTargetUid}
              onPreviewMedia={(attachment, msg) =>
                chat.setViewerMedia({
                  attachment,
                  messageId: msg.id,
                  senderUid: msg.senderUid,
                  senderType: msg.senderType,
                  senderName: msg.senderName,
                  senderRoleLabel: msg.senderRoleLabel,
                })
              }
              onOpenViewOnce={chat.handleOpenViewOnce}
              openingViewOnceId={chat.openingViewOnceId}
              onCopySuccess={handleCopySuccess}
              onError={handleErrorToast}
              firstUnreadMessageId={chat.firstUnreadMessageId}
              quickReplies={chat.quickReplies}
              legalNoticeChat={chat.legalNoticeChat}
              councilors={publicCouncilors}
              commissions={commissions}
              onMarkMessagesSeen={chat.handleMarkMessagesSeen}
              onUpdateCaseStatus={chat.handleUpdateCaseStatus}
              onReassignCase={chat.handleReassignCase}
            />
          </div>

          {chat.infoOpen && (
            <RoomInfoPanel
              room={chat.selectedRoom}
              myUid={uid}
              members={chat.members}
              pins={chat.pins}
              canModerate={
                chat.selectedRoom.myRole === 'owner' ||
                chat.selectedRoom.myRole === 'admin' ||
                canModerate
              }
              isBlockedByMe={isDirectBlockedByMe}
              onToggleMute={() =>
                chat.handleMuteDuration(
                  chat.selectedRoom!,
                  chat.selectedRoom!.muted ? 'off' : 'forever'
                )
              }
              onMuteDuration={(dur) => chat.handleMuteDuration(chat.selectedRoom!, dur)}
              onUpdateRoomSettings={chat.handleUpdateRoomSettings}
              onRegenerateInviteCode={chat.handleRegenerateInviteCode}
              onRevokeInvite={chat.handleRevokeInvite}
              onAddMembers={chat.handleAddGroupMembers}
              onToggleMemberRole={chat.handleToggleGroupMemberRole}
              onTransferOwner={chat.handleTransferOwner}
              onRemoveMember={chat.handleRemoveGroupMember}
              onLeaveGroup={chat.handleLeaveGroup}
              onDeleteGroup={chat.handleDeleteGroup}
              onRefreshMembers={async () => {
                if (chat.selectedRoomId) {
                  await Promise.all([
                    chat.loadActiveRoomData(chat.selectedRoomId),
                    chat.fetchRooms(),
                  ]);
                }
              }}
              onClearChat={() => chat.handleClearRoomChat(chat.selectedRoom!.id)}
              onToggleBlockUser={chat.handleToggleBlockUser}
              onOpenReportRoom={() => setRoomReportOpen(true)}
              onUnpinMessage={async (messageId) => {
                const target = chat.messages.find((m) => m.id === messageId);
                if (target) await chat.handleTogglePin(target);
              }}
              onUnstarMessage={async (messageId) => {
                await apiRequest(`/api/chat/messages/${messageId}/star`, {
                  method: 'DELETE',
                  skipRefresh: true,
                });
                chat.setMessages((prev) =>
                  prev.map((m) => (m.id === messageId ? { ...m, isStarred: false } : m))
                );
              }}
              onJumpToMessage={(msgId) => {
                chat.setInfoOpen(false);
                window.setTimeout(() => {
                  const el = document.getElementById(`chat-msg-${msgId}`);
                  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 60);
              }}
              onViewProfile={setProfileTargetUid}
              onPreviewMedia={(file) =>
                chat.setViewerMedia({
                  attachment: file,
                  messageId: file.messageId,
                  senderUid: file.senderUid,
                  senderName: file.senderName,
                  senderRoleLabel: file.senderRoleLabel,
                })
              }
              onDeleteAttachment={requestConfirmDeleteAttachment}
              onError={handleErrorToast}
              filesRefreshKey={chat.filesVersion}
              onClose={() => chat.setInfoOpen(false)}
            />
          )}
        </div>
      ) : (
        <div className="hidden lg:flex flex-1 flex-col items-center justify-center text-center p-8 space-y-3 bg-[var(--cmj-bg)]">
          <div className="h-14 w-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <MessageCircle className="h-7 w-7" />
          </div>
          <h3 className="text-base font-extrabold text-[var(--cmj-text)]">
            Chat Interno CMJ Flandes
          </h3>
          <p className="text-xs text-[var(--cmj-text-muted)] max-w-sm">
            Selecciona una sala de comisión, el canal general, un grupo de trabajo o inicia una conversación privada 1 a 1.
          </p>
        </div>
      )}

      <NewChatModal
        open={newChatOpen}
        myUid={uid}
        onSelectCouncilor={chat.handleCreateDirectChat}
        onClose={() => setNewChatOpen(false)}
      />

      <NewGroupModal
        open={newGroupOpen}
        myUid={uid}
        onCreateGroup={chat.handleCreateGroup}
        onJoinByCode={chat.handleJoinByCode}
        onClose={() => setNewGroupOpen(false)}
      />

      {chat.selectedRoom && (
        <ReportChatModal
          open={roomReportOpen}
          roomName={chat.selectedRoom.name}
          onSubmit={chat.handleReportChat}
          onClose={() => setRoomReportOpen(false)}
        />
      )}

      <MediaViewer
        attachment={chat.viewerMedia?.attachment || null}
        senderName={chat.viewerMedia?.senderName}
        senderRoleLabel={chat.viewerMedia?.senderRoleLabel}
        carouselItems={chat.roomCarouselItems}
        currentIndex={chat.viewerIndex}
        onSelectIndex={(idx) => {
          const item = chat.roomCarouselItems[idx];
          if (item) {
            chat.setViewerMedia({
              attachment: item.attachment,
              messageId: item.messageId,
              senderUid: item.senderUid,
              senderType: item.senderType,
              senderName: item.senderName,
              senderRoleLabel: item.senderRoleLabel as RoleLabel | 'Ciudadano',
            });
          }
        }}
        canDelete={
          chat.viewerMedia
            ? chat.viewerMedia.senderUid === uid ||
              Boolean(
                chat.selectedRoom &&
                  (chat.selectedRoom.myRole === 'owner' || chat.selectedRoom.myRole === 'admin')
              ) ||
              canModerate
            : false
        }
        onDelete={
          chat.viewerMedia
            ? () => {
                void requestConfirmDeleteAttachment(
                  chat.viewerMedia!.messageId,
                  chat.viewerMedia!.attachment
                );
              }
            : undefined
        }
        onViewProfile={
          chat.viewerMedia &&
          chat.viewerMedia.senderType !== 'citizen' &&
          chat.viewerMedia.senderRoleLabel !== 'Ciudadano'
            ? () => {
                const target = chat.viewerMedia!.senderUid;
                chat.setViewerMedia(null);
                setProfileTargetUid(target);
              }
            : undefined
        }
        onClose={() => chat.setViewerMedia(null)}
      />

      <ViewOnceModal data={chat.viewOnceModal} onClose={() => chat.setViewOnceModal(null)} />

      <ConfirmDialog
        open={Boolean(pendingAttachmentDelete)}
        title={
          pendingAttachmentDelete?.attachment.kind === 'image'
            ? '¿Eliminar esta foto?'
            : pendingAttachmentDelete?.attachment.kind === 'video'
            ? '¿Eliminar este video?'
            : pendingAttachmentDelete?.attachment.kind === 'voice'
            ? '¿Eliminar esta nota de voz?'
            : pendingAttachmentDelete?.attachment.kind === 'audio'
            ? '¿Eliminar este audio?'
            : '¿Eliminar este archivo?'
        }
        description={
          pendingAttachmentDelete
            ? `Se retirará «${pendingAttachmentDelete.attachment.fileName}» del chat para todos los integrantes.`
            : ''
        }
        confirmLabel="Eliminar"
        loading={deletingAttachmentBusy}
        onCancel={() => {
          if (!deletingAttachmentBusy && pendingAttachmentDelete) {
            pendingAttachmentDelete.resolve(false);
            setPendingAttachmentDelete(null);
          }
        }}
        onConfirm={async () => {
          if (!pendingAttachmentDelete) return;
          setDeletingAttachmentBusy(true);
          try {
            const ok = await chat.handleDeleteAttachment(
              pendingAttachmentDelete.messageId,
              pendingAttachmentDelete.attachment.id
            );
            pendingAttachmentDelete.resolve(ok);
            setPendingAttachmentDelete(null);
          } finally {
            setDeletingAttachmentBusy(false);
          }
        }}
      />

      {profileTargetCouncilor && (
        <CouncilorProfileModal
          councilor={profileTargetCouncilor}
          commissions={commissions}
          initialHeartCount={0}
          initialHearted={false}
          viewerUid={uid}
          onClose={() => setProfileTargetUid(null)}
          onHeartChange={() => {}}
        />
      )}

      <ResponsiveModal
        open={citizenAdminOpen && isLeadership}
        onClose={() => setCitizenAdminOpen(false)}
        title="Cuentas Ciudadanas y Configuración Legal"
        maxWidthClass="sm:max-w-5xl"
      >
        <CitizenAdminModule />
      </ResponsiveModal>
    </div>
  );
}

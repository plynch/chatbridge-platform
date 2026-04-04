import NiceModal, { useModal } from '@ebay/nice-modal-react'
import { Button, Text } from '@mantine/core'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AdaptiveModal } from '@/components/common/AdaptiveModal'
import { trackingEvent } from '@/packages/event'
import { clearConversationList } from '@/stores/sessionActions'

const ClearSessionList = NiceModal.create(() => {
  const modal = useModal()
  const { t } = useTranslation()

  useEffect(() => {
    trackingEvent('clear_conversation_list_window', { event_category: 'screen_view' })
  }, [])

  const clean = () => {
    void clearConversationList(0)
    trackingEvent('clear_conversation_list', { event_category: 'user' })
    handleClose()
  }

  const handleClose = () => {
    modal.resolve()
    modal.hide()
  }

  return (
    <AdaptiveModal
      opened={modal.visible}
      onClose={() => {
        modal.resolve()
        modal.hide()
      }}
      centered
      title={t('Delete All Conversations')}
    >
      <Text>{t('Are you sure?')}</Text>

      <AdaptiveModal.Actions>
        <AdaptiveModal.CloseButton onClick={handleClose} autoFocus>
          {t('Nevermind.')}
        </AdaptiveModal.CloseButton>
        <Button onClick={clean} color="chatbox-error">
          {t('Yes. Delete them.')}
        </Button>
      </AdaptiveModal.Actions>
    </AdaptiveModal>
  )
})

export default ClearSessionList

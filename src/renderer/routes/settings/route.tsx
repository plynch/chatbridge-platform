import { ActionIcon, Box, Button, Flex, Stack, Text } from '@mantine/core'
import {
  IconAdjustmentsHorizontal,
  IconBook,
  IconBox,
  IconCategory,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardCheck,
  IconCircleDottedLetterM,
  IconFileText,
  IconHome2,
  IconInfoCircle,
  IconKeyboard,
  IconLayoutGrid,
  IconMessages,
  IconShieldLock,
  IconWorldWww,
} from '@tabler/icons-react'
import { createFileRoute, Link, Outlet, useCanGoBack, useRouter, useRouterState } from '@tanstack/react-router'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { Toaster } from 'sonner'
import Divider from '@/components/common/Divider'
import Page from '@/components/layout/Page'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import platform from '@/platform'
import { featureFlags } from '@/utils/feature-flags'

const ITEMS = [
  {
    key: 'auth',
    label: 'Saved Logins',
    desktopTo: '/settings',
    mobileTo: '/settings/auth',
    matches: ['/settings', '/settings/auth'],
    icon: <IconShieldLock className="w-full h-full" />,
  },
  {
    key: 'provider',
    label: 'Model Provider',
    matches: ['/settings/provider'],
    icon: <IconCategory className="w-full h-full" />,
  },
  {
    key: 'default-models',
    label: 'Default Models',
    matches: ['/settings/default-models'],
    icon: <IconBox className="w-full h-full" />,
  },
  {
    key: 'web-search',
    label: 'Web Search',
    matches: ['/settings/web-search'],
    icon: <IconWorldWww className="w-full h-full" />,
  },
  ...(featureFlags.mcp
    ? [
        {
          key: 'mcp',
          label: 'MCP',
          matches: ['/settings/mcp'],
          icon: <IconCircleDottedLetterM className="w-full h-full" />,
        },
      ]
    : []),
  ...(featureFlags.knowledgeBase
    ? [
        {
          key: 'knowledge-base',
          label: 'Knowledge Base',
          matches: ['/settings/knowledge-base'],
          icon: <IconBook className="w-full h-full" />,
        },
      ]
    : []),
  {
    key: 'document-parser',
    label: 'Document Parser',
    matches: ['/settings/document-parser'],
    icon: <IconFileText className="w-full h-full" />,
  },
  {
    key: 'reviews',
    label: 'App Reviews',
    matches: ['/settings/reviews'],
    icon: <IconClipboardCheck className="w-full h-full" />,
  },
  {
    key: 'chat',
    label: 'Chat Settings',
    matches: ['/settings/chat'],
    icon: <IconMessages className="w-full h-full" />,
  },
  ...(platform.type === 'mobile'
    ? []
    : [
        {
          key: 'hotkeys',
          label: 'Keyboard Shortcuts',
          matches: ['/settings/hotkeys'],
          icon: <IconKeyboard className="w-full h-full" />,
        },
      ]),
  {
    key: 'general',
    label: 'General Settings',
    matches: ['/settings/general'],
    icon: <IconAdjustmentsHorizontal className="w-full h-full" />,
  },
]

export const Route = createFileRoute('/settings')({
  component: RouteComponent,
})

export function RouteComponent() {
  const { t } = useTranslation()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const isSmallScreen = useIsSmallScreen()

  return (
    <Page
      title={t('Settings')}
      left={
        isSmallScreen && canGoBack ? (
          <ActionIcon
            className="controls"
            variant="subtle"
            size={28}
            color="chatbox-secondary"
            mr="sm"
            onClick={() => router.history.back()}
          >
            <IconChevronLeft />
          </ActionIcon>
        ) : undefined
      }
    >
      <SettingsRoot />
      <Toaster richColors position="bottom-center" />
    </Page>
  )
}

export function SettingsRoot() {
  const { t } = useTranslation()
  const router = useRouter()
  const routerState = useRouterState()
  const pathname = routerState.location.pathname
  const isSmallScreen = useIsSmallScreen()
  const isSavedLoginsSurface = pathname === '/settings' || pathname === '/settings/' || pathname === '/settings/auth'

  if (isSavedLoginsSurface) {
    return (
      <Flex flex={1} h="100%">
        <Box flex={1} maw={960} mx="auto" px="md" py="sm">
          <Flex justify="space-between" align="center" gap="sm" mb="md" wrap="wrap">
            <Text c="dimmed" size="sm">
              Manage your ChatBridge account and the saved provider logins approved apps can use on your behalf.
            </Text>
            <Flex gap="sm" wrap="wrap">
              <Button
                variant="light"
                radius="xl"
                leftSection={<ScalableIcon icon={IconHome2} size={16} />}
                onClick={() => void router.navigate({ to: '/' })}
              >
                Home
              </Button>
              <Button
                variant="subtle"
                radius="xl"
                leftSection={<ScalableIcon icon={IconLayoutGrid} size={16} />}
                onClick={() => void router.navigate({ to: '/apps' })}
              >
                Apps
              </Button>
            </Flex>
          </Flex>
          <Outlet />
        </Box>
      </Flex>
    )
  }

  return (
    <Flex flex={1} h="100%" miw={isSmallScreen ? undefined : 800}>
      {(!isSmallScreen || pathname === '/settings') && (
        <Stack
          p={isSmallScreen ? 0 : 'xs'}
          gap={isSmallScreen ? 0 : 'xs'}
          maw={isSmallScreen ? undefined : 256}
          className={clsx(
            'border-solid border-0 border-r overflow-auto border-chatbox-border-primary',
            isSmallScreen ? 'w-full border-r-0' : 'flex-[1_0_auto]'
          )}
        >
          {ITEMS.map((item) => {
            const target = (isSmallScreen ? item.mobileTo : item.desktopTo) || (`/settings/${item.key}` as const)
            const isActive = item.matches.some((match) => pathname === match || pathname.startsWith(`${match}/`))

            return (
              <Link
                disabled={pathname === target || (!isSmallScreen && isActive)}
                key={item.key}
                to={target as any}
                className={'block no-underline w-full'}
              >
                <Flex
                  component="span"
                  gap="xs"
                  p="md"
                  pr="xl"
                  py={isSmallScreen ? 'sm' : undefined}
                  align="center"
                  c={isActive ? 'chatbox-brand' : 'chatbox-secondary'}
                  bg={isActive ? 'var(--chatbox-background-brand-secondary)' : 'transparent'}
                  className={clsx(
                    ' cursor-pointer select-none rounded-md',
                    isActive ? '' : 'hover:!bg-chatbox-background-gray-secondary'
                  )}
                >
                  <Box component="span" flex="0 0 auto" w={20} h={20} mr="xs">
                    {item.icon}
                  </Box>
                  <Text
                    flex={1}
                    lineClamp={1}
                    span={true}
                    className={`!text-inherit ${isSmallScreen ? 'min-h-[32px] leading-[32px]' : ''}`}
                  >
                    {t(item.label)}
                  </Text>
                  {isSmallScreen && (
                    <ScalableIcon icon={IconChevronRight} size={20} className="!text-chatbox-tint-tertiary" />
                  )}
                </Flex>

                {isSmallScreen && <Divider />}
              </Link>
            )
          })}

          {isSmallScreen && (
            <Link to={`/about`} className={'block no-underline w-full'}>
              <Flex
                component="span"
                gap="xs"
                p="md"
                pr="xl"
                py="sm"
                align="center"
                c={'chatbox-secondary'}
                className={clsx(' cursor-pointer select-none rounded-md')}
              >
                <Box component="span" flex="0 0 auto" w={20} h={20} mr="xs">
                  <ScalableIcon icon={IconInfoCircle} size={20} />
                </Box>
                <Text
                  flex={1}
                  lineClamp={1}
                  span={true}
                  className={`!text-inherit ${isSmallScreen ? 'min-h-[32px] leading-[32px]' : ''}`}
                >
                  {t('About')}
                </Text>
                <ScalableIcon icon={IconChevronRight} size={20} className="!text-chatbox-tint-tertiary" />
              </Flex>

              {isSmallScreen && <Divider />}
            </Link>
          )}
        </Stack>
      )}
      {!(isSmallScreen && pathname === '/settings') && (
        <Box flex="1 1 80%" className="overflow-auto">
          <Outlet />
        </Box>
      )}
    </Flex>
  )
}

import { habitBoundary } from '@/features/countdown/habits';
import { aiApiBoundary, aiGearBoundary, aiRowBoundary } from '@/features/ai/boundaries';
import { withLayoutContext } from 'expo-router';
import type { ParamListBase, StackNavigationState } from '@react-navigation/native';
import {
  createBlankStackNavigator,
  type BlankStackNavigationOptions,
  type BlankStackNavigationEventMap,
} from 'react-native-screen-transitions/blank-stack';
import {
  filterTaskBoundary,
  matrixCreateBoundary,
  taskBoundary,
  todayCreateBoundary,
} from '@/features/tasks/listMotion';
import { ExpandScene, expandFrom } from '@/shared/components/navigation/expandTransition';

import { profileBoundary } from '@/features/settings/components/ProfileCard';
import { passwordBoundary, settingsBoundary } from '@/features/settings/components/SettingsSection';
import { aboutPrivacyBoundary } from '@/features/profile/screens/AboutScreen';

const { Navigator } = createBlankStackNavigator();
const WorkspaceStack = withLayoutContext<
  BlankStackNavigationOptions,
  typeof Navigator,
  StackNavigationState<ParamListBase>,
  BlankStackNavigationEventMap
>(Navigator);

export const unstable_settings = { initialRouteName: '(tabs)' };

function listTaskZoom({ route }: { route: { params?: { taskId?: string } } }) {
  return route.params?.taskId ? expandFrom(taskBoundary(route.params.taskId)) : {};
}

function habitZoom({ route }: { route: { params?: { habitId?: string } } }) {
  return expandFrom(habitBoundary(route.params?.habitId ?? 'new'));
}

const profileZoom = expandFrom(profileBoundary);
const settingsZoom = expandFrom(settingsBoundary);
const gearZoom = expandFrom(aiGearBoundary);
const aiSettingsZoom = expandFrom(aiRowBoundary);
const apiZoom = expandFrom(aiApiBoundary);
const passwordZoom = expandFrom(passwordBoundary);
const privacyZoom = expandFrom(aboutPrivacyBoundary);
const todayZoom = expandFrom(todayCreateBoundary);
function createZoom({ route }: { route: { params?: { quadrant?: string } } }) {
  return route.params?.quadrant
    ? expandFrom(matrixCreateBoundary(route.params.quadrant))
    : todayZoom;
}

function filterZoom({ route }: { route: { params?: { filter?: string; taskId?: string } } }) {
  const { filter, taskId } = route.params ?? {};
  return filter && taskId ? expandFrom(filterTaskBoundary(filter, taskId)) : {};
}

export default function WorkspaceLayout() {
  return (
    <WorkspaceStack initialRouteName="(tabs)" screenOptions={{ contentComponent: ExpandScene }}>
      <WorkspaceStack.Screen name="(tabs)" />
      <WorkspaceStack.Screen name="trash" />
      <WorkspaceStack.Screen name="habit/[habitId]" options={habitZoom} />
      <WorkspaceStack.Screen name="profile-edit" options={profileZoom} />
      <WorkspaceStack.Screen name="settings/index" options={({ route }) =>
        (route.params as { section?: string } | undefined)?.section === 'ai' ? gearZoom : settingsZoom} />
      <WorkspaceStack.Screen name="settings/ai" options={aiSettingsZoom} />
      <WorkspaceStack.Screen name="settings/ai-api" options={apiZoom} />
      <WorkspaceStack.Screen name="settings/change-password" options={passwordZoom} />
      <WorkspaceStack.Screen name="settings/privacy" options={privacyZoom} />
      <WorkspaceStack.Screen name="list/[listId]" />
      <WorkspaceStack.Screen name="list/[listId]/task/[taskId]" options={listTaskZoom} />
      <WorkspaceStack.Screen name="today/new" options={createZoom} />
      <WorkspaceStack.Screen name="filter/[filter]/[taskId]" options={filterZoom} />
    </WorkspaceStack>
  );
}

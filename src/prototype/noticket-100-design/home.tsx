import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Completed } from '@/app/plans/index';
import { Header, Loading, StreakCounter, Tabs, usePalette } from '@/components/reading-plans/ui';
import { useAuth } from '@/contexts/AuthContext';
import { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { Find, type FindProps } from './find';
import { MyPlans } from './my-plans';
import { Fresh, go } from './state';

type HomeTab = 'my' | 'find' | 'completed';
type HomeProps = {
  tab: HomeTab;
  loading?: boolean;
  noLongerFollowed?: boolean;
  find?: Omit<FindProps, 'loading'>;
  children?: ReactNode;
};

export const Home = (props: HomeProps) => (
  <Fresh>
    <HomeScreen {...props} />
  </Fresh>
);

const goNowhere = () => {};

function HomeScreen({ tab, loading, noLongerFollowed, find, children }: HomeProps) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { isAuthenticated: signedIn, isLoading: signingIn } = useAuth();
  const list = usePlanList({ enabled: signedIn });
  if (signingIn) return null;
  const following = !signedIn ? 'signed-out' : list.data?.active.length === 0 ? 'none' : 'several';
  const stateOf: Record<HomeTab, string> = {
    my: `my-plans/${following}`,
    find: signedIn ? 'find/shelves' : 'find/signed-out',
    completed: list.data?.completed.length === 0 ? 'completed/none' : 'completed/some',
  };
  const open = (key: HomeTab) => key !== tab && go(stateOf[key]);
  const items: { key: HomeTab; label: string }[] = [
    { key: 'my', label: t('reading_plans.home.myPlans') },
    { key: 'find', label: t('reading_plans.home.findPlans') },
    ...(signedIn ? [{ key: 'completed' as const, label: t('reading_plans.home.completed') }] : []),
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.backgroundPage }}>
      <Header
        title={t('reading_plans.common.title')}
        onBack={goNowhere}
        right={
          signedIn && list.data && !loading ? (
            <StreakCounter count={list.data.currentStreak} onPress={goNowhere} />
          ) : null
        }
      />
      <Tabs items={items} active={tab} onChange={open} />
      {tab === 'find' ? <Find {...find} loading={loading} /> : null}
      {tab === 'my' && loading ? <Loading /> : null}
      {tab === 'my' && !loading ? (
        <MyPlans
          list={list}
          signedIn={signedIn}
          noLongerFollowed={noLongerFollowed}
          onFind={() => open('find')}
        />
      ) : null}
      {tab === 'completed' ? <Completed list={list} onFind={() => open('find')} /> : null}
      {children}
    </View>
  );
}

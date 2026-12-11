import { MotionConfig } from 'motion/react';
import { MessageScreen } from '@/components/Screen';
import { SuggestCardDialog } from '@/components/SuggestCardDialog';
import { Toaster } from '@/components/Toaster';
import { matchRoute, usePathname } from '@/lib/router';
import { CreateScreen } from '@/screens/CreateScreen';
import { HomeScreen } from '@/screens/HomeScreen';
import { RoomScreen } from '@/screens/RoomScreen';
import { TvScreen } from '@/screens/TvScreen';

function CurrentScreen() {
  const route = matchRoute(usePathname());
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'create':
      return <CreateScreen />;
    case 'room':
      return <RoomScreen key={route.code} code={route.code} />;
    case 'tv':
      return <TvScreen key={route.code} code={route.code} />;
    case 'notFound':
      return <MessageScreen title="Няма такава страница" />;
  }
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <CurrentScreen />
      <SuggestCardDialog />
      <Toaster />
    </MotionConfig>
  );
}

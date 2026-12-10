import { Box, H2, Text } from '@adminjs/design-system';
import React from 'react';
import LiveRooms from './LiveRooms';

export default function Dashboard() {
  return (
    <Box>
      <Box variant="container" mb="xl">
        <H2>Българщина · админ</H2>
        <Text>
          Картите се редактират в Съдържание → Карти. Предложенията на играчите чакат в Съдържание →
          Предложения, където се одобряват или отхвърлят. Промените стигат до новите игри веднага;
          игрите, които вече текат, си пазят своите карти.
        </Text>
      </Box>
      <LiveRooms />
    </Box>
  );
}

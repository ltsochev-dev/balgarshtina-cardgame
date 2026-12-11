import {
  Badge,
  Box,
  Button,
  H2,
  Loader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Text,
} from '@adminjs/design-system';
import { ApiClient, useNotice } from 'adminjs';
import React, { useCallback, useEffect, useState } from 'react';

interface RoomPlayer {
  id: string;
  nickname: string;
  score: number;
  online: boolean;
  isHost: boolean;
}

interface RoomSummary {
  code: string;
  phase: string;
  locale: string;
  players: RoomPlayer[];
  connectedCount: number;
  watcherCount: number;
  idleForMs: number;
}

interface LiveRoomsResponse {
  rooms: RoomSummary[];
  notice?: { message: string; type: 'success' | 'error' };
}

type Command =
  | { command: 'close'; code: string }
  | { command: 'kick'; code: string; playerId: string };

const api = new ApiClient();
const PAGE_NAME = 'liveRooms';
const REFRESH_MS = 10_000;

const PHASES: Record<string, string> = {
  lobby: 'Лоби',
  submitting: 'Играят карти',
  judging: 'Съдия избира',
  voting: 'Гласуват',
  roundResult: 'Резултат',
  gameOver: 'Край',
};

function idleLabel(ms: number): string {
  if (ms === 0) return 'има свързани';
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? 'под минута без връзка' : `${minutes} мин. без връзка`;
}

/** Live rooms straight from the RoomManager in this process; refreshes every few seconds. */
export default function LiveRooms() {
  const addNotice = useNotice();
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .getPage({ pageName: PAGE_NAME })
      .then((response) => setRooms((response.data as LiveRoomsResponse).rooms))
      .catch(() => addNotice({ message: 'Стаите не се заредиха', type: 'error' }));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const send = (command: Command, question: string) => {
    if (!window.confirm(question)) return;
    setBusy(true);
    api
      .getPage({ pageName: PAGE_NAME, method: 'post', data: command })
      .then((response) => {
        const data = response.data as LiveRoomsResponse;
        setRooms(data.rooms);
        if (data.notice) addNotice(data.notice);
      })
      .catch(() => addNotice({ message: 'Заявката не успя', type: 'error' }))
      .finally(() => setBusy(false));
  };

  if (rooms === null) return <Loader />;

  return (
    <Box variant="container">
      <H2>Игри на живо ({rooms.length})</H2>
      {rooms.length === 0 ? (
        <Text>Няма отворени стаи.</Text>
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Код</TableCell>
              <TableCell>Фаза</TableCell>
              <TableCell>Играчи</TableCell>
              <TableCell>Активност</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {rooms.map((room) => (
              <TableRow key={room.code}>
                <TableCell>
                  <Text fontWeight="bold">{room.code}</Text>
                  <Text variant="sm">{room.locale}</Text>
                </TableCell>
                <TableCell>{PHASES[room.phase] ?? room.phase}</TableCell>
                <TableCell>
                  {room.players.map((player) => (
                    <Box key={player.id} flex alignItems="center" py="sm">
                      <Badge size="sm" variant={player.online ? 'success' : 'light'} mr="default">
                        {player.online ? 'онлайн' : 'офлайн'}
                      </Badge>
                      <Text mr="default">
                        {player.nickname}
                        {player.isHost ? ' (домакин)' : ''} · {player.score} т.
                      </Text>
                      <Button
                        size="sm"
                        variant="text"
                        color="danger"
                        disabled={busy}
                        onClick={() =>
                          send(
                            { command: 'kick', code: room.code, playerId: player.id },
                            `Да изгоня ли ${player.nickname} от ${room.code}?`,
                          )
                        }
                      >
                        Изгони
                      </Button>
                    </Box>
                  ))}
                  {room.watcherCount > 0 && <Text variant="sm">📺 {room.watcherCount} гледат</Text>}
                </TableCell>
                <TableCell>{idleLabel(room.idleForMs)}</TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      send(
                        { command: 'close', code: room.code },
                        `Да затворя ли стая ${room.code} за всички?`,
                      )
                    }
                  >
                    Затвори стаята
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Box>
  );
}

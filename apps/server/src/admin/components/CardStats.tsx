import {
  Badge,
  Box,
  FormGroup,
  H2,
  Input,
  Label,
  Loader,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Text,
} from '@adminjs/design-system';
import { ApiClient, useNotice } from 'adminjs';
import React, { type ChangeEvent, useCallback, useEffect, useState } from 'react';

type CardType = 'response' | 'prompt';
type Direction = 'asc' | 'desc';

interface Query {
  type: CardType;
  packId: number | null;
  locale: string | null;
  minPlays: number;
  sortBy: string;
  direction: Direction;
}

interface CardRow {
  cardId: number;
  packName: string;
  text: string;
  active: boolean;
  [stat: string]: number | string | boolean | null;
}

interface CardStatsResponse {
  query: Query;
  packs: { value: number; label: string }[];
  type: CardType;
  rows: CardRow[];
}

interface Option<T> {
  value: T;
  label: string;
}

interface Column {
  key: string;
  label: string;
  format: (value: number | null) => string;
}

const api = new ApiClient();
const PAGE_NAME = 'cardStats';

// @adminjs/fastify reads `.value` of every body field, so a null field crashes the request: empty filters are left out.
const withoutEmptyFilters = (query: Query) =>
  Object.fromEntries(Object.entries(query).filter(([, value]) => value !== null));

const count = (value: number | null) => (value === null ? '—' : String(value));
const percent = (value: number | null) =>
  value === null ? '—' : `${Math.round(value * 1000) / 10}%`;
const decimal = (value: number | null) => (value === null ? '—' : value.toFixed(1));

const COLUMNS: Record<CardType, Column[]> = {
  response: [
    { key: 'plays', label: 'Изиграна', format: count },
    { key: 'wins', label: 'Победи', format: count },
    { key: 'winRate', label: '% победи', format: percent },
  ],
  prompt: [
    { key: 'rounds', label: 'Рундове', format: count },
    { key: 'skipped', label: 'Пропуснати', format: count },
    { key: 'skipRate', label: '% пропуснати', format: percent },
    { key: 'averageSubmissions', label: 'Отговора средно', format: decimal },
  ],
};

const DEFAULT_SORT: Record<CardType, string> = { response: 'winRate', prompt: 'rounds' };

const TYPES: Option<CardType>[] = [
  { value: 'response', label: 'Отговори (бели)' },
  { value: 'prompt', label: 'Въпроси (черни)' },
];

const LOCALES: Option<string | null>[] = [
  { value: null, label: 'Всички езици' },
  { value: 'bg', label: 'bg' },
  { value: 'en', label: 'en' },
];

const ALL_PACKS: Option<number | null> = { value: null, label: 'Всички тестета' };

const INITIAL_QUERY: Query = {
  type: 'response',
  packId: null,
  locale: null,
  minPlays: 0,
  sortBy: DEFAULT_SORT.response,
  direction: 'desc',
};

/** Response and prompt cards with how often they were played and won, for balancing the decks. */
export default function CardStats() {
  const addNotice = useNotice();
  const [query, setQuery] = useState<Query>(INITIAL_QUERY);
  const [data, setData] = useState<CardStatsResponse | null>(null);

  const load = useCallback((next: Query) => {
    api
      .getPage({ pageName: PAGE_NAME, method: 'post', data: withoutEmptyFilters(next) })
      .then((response) => setData(response.data as CardStatsResponse))
      .catch(() => addNotice({ message: 'Статистиката не се зареди', type: 'error' }));
  }, []);

  useEffect(() => load(query), [load, query]);

  const update = (patch: Partial<Query>) => setQuery((current) => ({ ...current, ...patch }));

  const sortBy = (key: string) =>
    update({
      sortBy: key,
      direction: query.sortBy === key && query.direction === 'desc' ? 'asc' : 'desc',
    });

  const arrow = (key: string) =>
    query.sortBy === key ? (query.direction === 'desc' ? ' ↓' : ' ↑') : '';

  if (data === null) return <Loader />;

  const packOptions: Option<number | null>[] = [ALL_PACKS, ...data.packs];
  const columns = COLUMNS[data.type];

  return (
    <Box variant="container">
      <H2>Статистика на картите</H2>
      <Text mb="lg">
        Отговорите се броят само в рундове с победител. При карти с pick 2 и 3 всяка карта от
        изиграната комбинация получава победата. Въпросите нямат победа: виж колко пъти са
        пропуснати и колко отговора са събрали средно.
      </Text>
      <Box flex flexDirection="row" flexWrap="wrap" mb="lg">
        <FormGroup mr="lg" width={220}>
          <Label>Вид карти</Label>
          <Select
            value={TYPES.find((option) => option.value === query.type)}
            options={TYPES}
            onChange={(selected: Option<CardType> | null) => {
              const type = selected?.value ?? 'response';
              update({ type, sortBy: DEFAULT_SORT[type], direction: 'desc' });
            }}
          />
        </FormGroup>
        <FormGroup mr="lg" width={260}>
          <Label>Тесте</Label>
          <Select
            value={packOptions.find((option) => option.value === query.packId) ?? ALL_PACKS}
            options={packOptions}
            onChange={(selected: Option<number | null> | null) =>
              update({ packId: selected?.value ?? null })
            }
          />
        </FormGroup>
        <FormGroup mr="lg" width={160}>
          <Label>Език на игрите</Label>
          <Select
            value={LOCALES.find((option) => option.value === query.locale)}
            options={LOCALES}
            onChange={(selected: Option<string | null> | null) =>
              update({ locale: selected?.value ?? null })
            }
          />
        </FormGroup>
        <FormGroup width={160}>
          <Label>{query.type === 'response' ? 'Изиграна поне' : 'Рундове поне'}</Label>
          <Input
            type="number"
            min={0}
            value={query.minPlays}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              update({ minPlays: Math.max(0, Number(event.target.value) || 0) })
            }
          />
        </FormGroup>
      </Box>
      <Text variant="sm" mb="default">
        {data.rows.length} карти · подреждане с клик върху заглавие на колона
      </Text>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell onClick={() => sortBy('cardId')} style={{ cursor: 'pointer' }}>
              №{arrow('cardId')}
            </TableCell>
            <TableCell>Текст</TableCell>
            <TableCell>Тесте</TableCell>
            {columns.map((column) => (
              <TableCell
                key={column.key}
                onClick={() => sortBy(column.key)}
                style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {column.label}
                {arrow(column.key)}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {data.rows.map((row) => (
            <TableRow key={row.cardId}>
              <TableCell>
                <a href={`/admin/resources/cards/records/${row.cardId}/show`}>{row.cardId}</a>
              </TableCell>
              <TableCell>
                {row.text}
                {row.active ? null : (
                  <Badge size="sm" variant="light" ml="default">
                    неактивна
                  </Badge>
                )}
              </TableCell>
              <TableCell>{row.packName}</TableCell>
              {columns.map((column) => (
                <TableCell key={column.key}>
                  {column.format(row[column.key] as number | null)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

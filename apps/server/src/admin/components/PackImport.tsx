import {
  Badge,
  Box,
  Button,
  CheckBox,
  FormGroup,
  H2,
  H4,
  Label,
  Loader,
  MessageBox,
  Text,
  TextArea,
} from '@adminjs/design-system';
import { ApiClient, useNotice } from 'adminjs';
import React, { type ChangeEvent, useState } from 'react';

interface PlanSummary {
  added: number;
  changed: number;
  retired: number;
  unchanged: number;
  warnings: number;
  errors: number;
}

interface PlanView {
  slug: string;
  mode: 'create' | 'update';
  packChanges: string[];
  summary: PlanSummary;
  added: { source: string; importId: string | null; type: string; text: string }[];
  changed: { source: string; cardId: number; fields: string[]; text: string }[];
  retired: { importId: string; cardId: number; text: string }[];
  warnings: string[];
  errors: string[];
}

type PackImportResponse =
  | { status: 'empty' }
  | { status: 'invalid'; errors: string[] }
  | { status: 'exists'; slug: string }
  | { status: 'refused' | 'planned' | 'imported'; plan: PlanView };

interface Checked {
  text: string;
  update: boolean;
}

const api = new ApiClient();
const PAGE_NAME = 'packImport';
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const FIELD_LABELS: Record<string, string> = {
  text: 'текст',
  translations: 'преводи',
  draw: 'draw',
  nsfw: '18+',
  active: 'активна отново',
  name: 'име',
  description: 'описание',
  sortOrder: 'подредба',
};

const fieldList = (fields: string[]) =>
  fields.map((field) => FIELD_LABELS[field] ?? field).join(', ');

function summaryLine({ summary }: PlanView): string {
  return `${summary.added} нови, ${summary.changed} променени, ${summary.retired} спрени, ${summary.unchanged} без промяна, ${summary.warnings} предупреждения, ${summary.errors} грешки`;
}

function Lines({ title, lines, color }: { title: string; lines: string[]; color?: string }) {
  if (lines.length === 0) return null;
  return (
    <Box mb="lg">
      <H4>{title}</H4>
      {lines.map((line, index) => (
        <Text key={index} color={color} style={{ fontFamily: 'monospace' }}>
          {line}
        </Text>
      ))}
    </Box>
  );
}

function CardList({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <details style={{ marginBottom: 16 }}>
      <summary style={{ cursor: 'pointer' }}>
        {title} ({lines.length})
      </summary>
      {lines.map((line, index) => (
        <Text key={index} variant="sm">
          {line}
        </Text>
      ))}
    </details>
  );
}

function PlanDetails({ plan }: { plan: PlanView }) {
  return (
    <Box>
      <Text mb="default">
        Тесте <b>{plan.slug}</b>:{' '}
        {plan.mode === 'create'
          ? 'ново тесте'
          : plan.packChanges.length > 0
            ? `променя се ${fieldList(plan.packChanges)}`
            : 'данните на тестето без промяна'}
      </Text>
      <Text mb="lg">
        <b>{summaryLine(plan)}</b>
      </Text>
      <Lines title="Грешки" lines={plan.errors} color="error" />
      <Lines title="Предупреждения (повтарящ се текст)" lines={plan.warnings} />
      <CardList
        title="Нови карти"
        lines={plan.added.map((card) => `${card.source} → ${card.importId}: ${card.text}`)}
      />
      <CardList
        title="Променени карти"
        lines={plan.changed.map(
          (card) => `${card.source} #${card.cardId} [${fieldList(card.fields)}]: ${card.text}`,
        )}
      />
      <CardList
        title="Спрени карти (active = false)"
        lines={plan.retired.map((card) => `${card.importId} #${card.cardId}: ${card.text}`)}
      />
    </Box>
  );
}

/** Upload or paste a `.pack.json`, see what importing it would change, then confirm. */
export default function PackImport() {
  const addNotice = useNotice();
  const [text, setText] = useState('');
  const [update, setUpdate] = useState(false);
  const [response, setResponse] = useState<PackImportResponse | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [sending, setSending] = useState(false);

  const send = (confirm: boolean) => {
    setSending(true);
    api
      .getPage({ pageName: PAGE_NAME, method: 'post', data: { text, update, confirm } })
      .then((reply) => {
        const data = reply.data as PackImportResponse;
        setResponse(data);
        const clean = data.status === 'planned' && data.plan.errors.length === 0;
        setChecked(clean ? { text, update } : null);
        if (data.status === 'imported') {
          addNotice({ message: `Тестето ${data.plan.slug} е импортирано`, type: 'success' });
        }
      })
      .catch(() => addNotice({ message: 'Заявката не успя', type: 'error' }))
      .finally(() => setSending(false));
  };

  const readFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      addNotice({ message: 'Файлът е над 2 MB', type: 'error' });
      return;
    }
    file
      .text()
      .then((content) => {
        setText(content);
        setResponse(null);
        setChecked(null);
      })
      .catch(() => addNotice({ message: 'Файлът не се прочете', type: 'error' }));
  };

  const canImport = checked !== null && checked.text === text && checked.update === update;

  return (
    <Box variant="container">
      <H2>Импорт на тесте</H2>
      <Text mb="lg">
        Качете или поставете файл <code>.pack.json</code>. Първо се проверява и показва какво ще се
        промени; нищо не се записва, докато не потвърдите. Файл с грешка не импортира нищо. Схемата
        на формата е на <a href="/pack.schema.json">/pack.schema.json</a>.
      </Text>
      <FormGroup>
        <Label>Файл</Label>
        <input type="file" accept=".json,application/json" onChange={readFile} />
      </FormGroup>
      <FormGroup>
        <Label>Съдържание</Label>
        <TextArea
          width={1}
          rows={14}
          value={text}
          style={{ fontFamily: 'monospace' }}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value)}
        />
      </FormGroup>
      <FormGroup>
        <CheckBox id="update" checked={update} onChange={() => setUpdate(!update)} />
        <Label inline htmlFor="update" ml="default">
          Обнови съществуващо тесте (файлът печели: картите липсващи във файла се спират)
        </Label>
      </FormGroup>
      <Box mb="xl">
        <Button
          type="button"
          mr="default"
          disabled={sending || text.trim() === ''}
          onClick={() => send(false)}
        >
          {sending && <Loader />}
          Провери
        </Button>
        <Button
          type="button"
          variant="contained"
          disabled={sending || !canImport}
          onClick={() => send(true)}
        >
          Импортирай
        </Button>
      </Box>
      {response?.status === 'invalid' && (
        <>
          <MessageBox
            mb="lg"
            variant="danger"
            message="Файлът има грешки; нищо не е импортирано."
          />
          <Lines title="Грешки" lines={response.errors} color="error" />
        </>
      )}
      {response?.status === 'exists' && (
        <MessageBox
          mb="lg"
          variant="danger"
          message={`Тесте „${response.slug}“ вече съществува. Отметнете „Обнови съществуващо тесте“, за да го обновите.`}
        />
      )}
      {(response?.status === 'planned' ||
        response?.status === 'refused' ||
        response?.status === 'imported') && (
        <>
          <Box mb="lg">
            {response.status === 'imported' ? (
              <Badge variant="success">Импортирано</Badge>
            ) : response.status === 'refused' ? (
              <Badge variant="danger">Грешки: нищо не е импортирано</Badge>
            ) : (
              <Badge variant="info">Проверка: нищо не е записано</Badge>
            )}
          </Box>
          <PlanDetails plan={response.plan} />
        </>
      )}
    </Box>
  );
}

import { Box, Button, Loader, Text } from '@adminjs/design-system';
import { type ActionProps, ApiClient, useNotice } from 'adminjs';
import React, { useState } from 'react';

interface ExportResponse {
  file?: unknown;
  notice?: { message: string; type: 'success' | 'error' };
}

const api = new ApiClient();

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Downloads the pack as a `.pack.json` in the latest format. */
export default function PackExport({ record, resource, action }: ActionProps) {
  const addNotice = useNotice();
  const [sending, setSending] = useState(false);
  if (!record) return null;
  const slug = String(record.params.slug ?? 'pack');

  const exportFile = () => {
    setSending(true);
    api
      .recordAction({
        resourceId: resource.id,
        recordId: record.id,
        actionName: action.name,
        data: { schemaUrl: `${window.location.origin}/pack.schema.json` },
      })
      .then((response) => {
        const data = response.data as ExportResponse;
        if (!data.file) {
          addNotice(data.notice ?? { message: 'Експортът не успя', type: 'error' });
          return;
        }
        download(`${slug}.pack.json`, `${JSON.stringify(data.file, null, 2)}\n`);
      })
      .catch(() => addNotice({ message: 'Експортът не успя', type: 'error' }))
      .finally(() => setSending(false));
  };

  return (
    <Box variant="container">
      <Text mb="lg">
        Изтегля активните карти на тестето като <code>{slug}.pack.json</code>. Карта без id във
        файла (създадена в админа) получава id <code>c&lt;номер&gt;</code>, което се записва в
        базата, за да може редактираният файл да се импортира обратно с „Обнови съществуващо тесте“,
        без да дублира карти. Спрените карти не влизат във файла.
      </Text>
      <Button type="button" variant="contained" disabled={sending} onClick={exportFile}>
        {sending && <Loader />}
        Изтегли {slug}.pack.json
      </Button>
    </Box>
  );
}

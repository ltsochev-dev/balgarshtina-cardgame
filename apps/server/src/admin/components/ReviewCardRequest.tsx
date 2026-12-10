import {
  Box,
  Button,
  CheckBox,
  FormGroup,
  Input,
  Label,
  Loader,
  MessageBox,
  Select,
  Text,
  TextArea,
} from '@adminjs/design-system';
import { type ActionProps, ApiClient, useActionResponseHandler, useNotice } from 'adminjs';
import React, { type ChangeEvent, type FormEvent, useEffect, useState } from 'react';

interface PackOption {
  value: number;
  label: string;
}

interface ReviewResponse {
  packs?: PackOption[];
  errors?: Record<string, string>;
}

const api = new ApiClient();

/** The form behind both review actions on a card suggestion: "approve" and "reject". */
export default function ReviewCardRequest({ record, resource, action }: ActionProps) {
  const approving = action.name === 'approve';
  const isPrompt = record?.params.type === 'prompt';
  const handleResponse = useActionResponseHandler();
  const addNotice = useNotice();
  const [packs, setPacks] = useState<PackOption[] | null>(approving ? null : []);
  const [text, setText] = useState<string>(record?.params.text ?? '');
  const [pack, setPack] = useState<PackOption | null>(null);
  const [draw, setDraw] = useState('0');
  const [nsfw, setNsfw] = useState<boolean>(
    record?.params.nsfw === true || record?.params.nsfw === 'true',
  );
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!approving || !record) return;
    api
      .recordAction({ resourceId: resource.id, recordId: record.id, actionName: action.name })
      .then((response) => {
        const options = (response.data as ReviewResponse).packs ?? [];
        setPacks(options);
        setPack(options[0] ?? null);
      })
      .catch(() => setPacks([]));
  }, [approving, record?.id]);

  if (!record) return null;
  if (packs === null) return <Loader />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    const data = approving ? { text, packId: pack?.value ?? '', draw, nsfw } : { note };
    api
      .recordAction({ resourceId: resource.id, recordId: record.id, actionName: action.name, data })
      .then((response) => {
        setErrors((response.data as ReviewResponse).errors ?? {});
        handleResponse(response);
      })
      .catch(() => addNotice({ message: 'Заявката не успя', type: 'error' }))
      .finally(() => setSending(false));
  };

  return (
    <Box as="form" onSubmit={submit} variant="container">
      {approving ? (
        <>
          {packs.length === 0 && (
            <MessageBox
              mb="xl"
              variant="danger"
              message="Няма тестета. Първо създайте тесте в Packs."
            />
          )}
          <FormGroup error={Boolean(errors.text)}>
            <Label required>Текст на картата</Label>
            <TextArea
              width={1}
              rows={3}
              value={text}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value)}
            />
            {errors.text && <Text color="error">{errors.text}</Text>}
            {isPrompt && <Text variant="sm">Празните места са ___; pick се брои от тях.</Text>}
          </FormGroup>
          <FormGroup error={Boolean(errors.packId)}>
            <Label required>Тесте</Label>
            <Select
              value={pack}
              options={packs}
              onChange={(selected: PackOption | null) => setPack(selected)}
            />
            {errors.packId && <Text color="error">{errors.packId}</Text>}
          </FormGroup>
          {isPrompt && (
            <FormGroup error={Boolean(errors.draw)}>
              <Label>draw (допълнителни карти преди хода)</Label>
              <Input
                type="number"
                min={0}
                max={3}
                value={draw}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setDraw(event.target.value)}
              />
              {errors.draw && <Text color="error">{errors.draw}</Text>}
            </FormGroup>
          )}
          <FormGroup>
            <CheckBox id="nsfw" checked={nsfw} onChange={() => setNsfw(!nsfw)} />
            <Label inline htmlFor="nsfw" ml="default">
              18+
            </Label>
          </FormGroup>
        </>
      ) : (
        <FormGroup>
          <Label>Бележка (по желание, вижда се само тук)</Label>
          <TextArea
            width={1}
            rows={3}
            value={note}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setNote(event.target.value)}
          />
        </FormGroup>
      )}
      <Button
        type="submit"
        variant={approving ? 'contained' : 'danger'}
        disabled={sending || (approving && !pack)}
      >
        {sending && <Loader />}
        {approving ? 'Одобри и добави картата' : 'Отхвърли'}
      </Button>
    </Box>
  );
}

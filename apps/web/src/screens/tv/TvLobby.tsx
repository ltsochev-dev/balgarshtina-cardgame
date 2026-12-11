import { MIN_PLAYERS, type PlayerView } from '@balgarshtina/protocol';
import { modeTitle } from '@/components/ModePicker';
import { QrCode } from '@/components/QrCode';
import { plural } from '@/lib/messages';
import { roomAddress, roomUrl } from '@/lib/router';

export function TvLobby({ code, view }: { code: string; view: PlayerView }) {
  const missing = MIN_PLAYERS - view.players.length;
  const host = view.players.find((player) => player.isHost);
  const url = roomUrl(code);
  return (
    <div className="flex flex-1 items-center justify-center gap-16 px-10">
      <div className="flex max-w-xl flex-col gap-5">
        <span className="text-sm font-bold tracking-widest text-muted">ВЛЕЗТЕ ОТ ТЕЛЕФОНА СИ</span>
        <span className="font-display text-[7.5rem] leading-none font-extrabold tracking-[0.18em]">
          {code}
        </span>
        <span className="text-2xl text-muted">{roomAddress(code)}</span>
        <p className="m-0 text-xl">
          {missing > 0
            ? `Нужни са още ${plural(missing, 'играч', 'играчи')}, за да започнем.`
            : `Чакаме ${host?.nickname ?? 'домакина'} да започне играта.`}
        </p>
        <p className="m-0 text-lg text-muted">
          {modeTitle(view.settings.mode)} · игра до{' '}
          {plural(view.settings.scoreLimit, 'точка', 'точки')}
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <QrCode text={url} label={`QR код за стая ${code}`} className="size-72 p-1" />
        <span className="text-lg text-muted">Сканирай, за да влезеш</span>
      </div>
    </div>
  );
}

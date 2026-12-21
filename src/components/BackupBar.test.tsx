import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackupBar } from './BackupBar';

test('wczytanie backupu wola onImportJson z trescia pliku', async () => {
  const onImportJson = vi.fn();
  render(<BackupBar onImportJson={onImportJson} />);

  const file = new File(['{"version":1,"decks":[]}'], 'backup.json', { type: 'application/json' });
  await userEvent.upload(screen.getByTestId('input-import'), file);

  await waitFor(() => expect(onImportJson).toHaveBeenCalledWith('{"version":1,"decks":[]}'));
});

test('to samo pole przyjmuje drugi plik pod rzad', async () => {
  const onImportJson = vi.fn();
  render(<BackupBar onImportJson={onImportJson} />);

  const pole = screen.getByTestId('input-import');
  await userEvent.upload(pole, new File(['{"version":1,"decks":[]}'], 'a.json', { type: 'application/json' }));
  await userEvent.upload(pole, new File(['{"version":1,"decks":[1]}'], 'b.json', { type: 'application/json' }));

  await waitFor(() => expect(onImportJson).toHaveBeenCalledTimes(2));
  expect(onImportJson).toHaveBeenLastCalledWith('{"version":1,"decks":[1]}');
});

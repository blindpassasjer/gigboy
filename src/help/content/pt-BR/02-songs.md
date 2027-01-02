---
title: Músicas e a biblioteca
summary: Adicione, importe, encontre, transponha e edite músicas.
---

Toda música no Gigboy é guardada como texto **ChordPro** simples, então suas músicas nunca ficam presas ao app: você sempre pode baixá-las como arquivos comuns.

## A biblioteca

A **Biblioteca** reúne todas as músicas da sua banda. Clique em uma música para abri-la. A chave lista/grade no canto superior direito muda a forma como as músicas aparecem.

![A biblioteca da banda.](library)

### Buscar, ordenar e filtrar

- Digite na caixa de busca para procurar por **título, artista, tags ou idioma**.
- O menu de ordenação organiza as músicas por nome, artista, idioma ou data de inclusão.
- **Filtros** restringe a lista por tom e por andamento (lento, médio, animado, rápido).

![Filtrando por tom e andamento.](library-filters)

## Adicionando músicas

Há três formas de incluir uma música:

- **Escrever**: aperte **Nova música** no topo da Biblioteca e preencha o formulário (veja [Escrevendo uma música](#escrevendo-uma-musica)).
- **Importar arquivos**: aperte **Importar** no topo da Biblioteca ("Importar arquivos de música ou um backup zip"). Solte arquivos ChordPro ou OnSong, ou um backup `.zip` inteiro ou um backup do SongbookPro (`.sbpbackup`), e o Gigboy os converte.
- **Colar uma cifra**: cole uma cifra do Ultimate Guitar, Chordify ou CifraClub na caixa da letra e o Gigboy a converte para ChordPro. Acordes escritos em solfejo (Dó Ré Mi) também são reconhecidos.

> **Dica:** Escolha uma lista em **Salvar na lista de músicas** no formulário, ou adicione a música enquanto estiver vendo uma lista de músicas, para já deixá-la organizada.

## Lendo uma música

![Uma música: ajustes, ferramentas e a cifra.](song-view)

Acima da cifra, a página da música tem duas partes:

- **Ajustes e ferramentas**: uma linha com **Tom** e **Meu capotraste**, um botão para cada [ferramenta](/help/practice-tools) (afinador, tempo, notas, gravador e mais) e **Show** no fim. O nome de cada botão fica embaixo dele, e um ponto em Notas, Gravador ou Arquivos indica que a música já tem algum. O tom é da banda, e o capotraste é só seu.
- **Ações**: adicionar a uma lista, atualizar a partir de um arquivo, baixar, histórico, editar e excluir.

### Transposição, capotraste e nomes dos acordes

- **−** e **+** ao lado de **Tom** descem ou sobem todos os acordes um semitom, e a caixa mostra o tom em que você está. Depois de mudar, **Original** embaixo da caixa leva você de volta. O tom é compartilhado: toda a banda vê a música nele. Quem só tem acesso de leitura não pode mudá-lo. As tablaturas também mudam; se uma nota ficasse abaixo da corda solta, a tablatura inteira aparece uma oitava acima.
- **Meu capotraste** é só seu e fica salvo em todos os dispositivos. Sozinho, ele não muda nem o tom nem os acordes. Marque **O capotraste move a música** para transpor com ele: a música muda para a banda toda e você mantém os acordes e as tablaturas que toca, com as casas contadas a partir do capotraste. Com a música em Dó e o capotraste na 2, você continua vendo Dó, e os outros veem Ré. Se alguém mudar o tom depois, tirar o capotraste não altera esse tom. Quem só tem acesso de leitura não pode mover a música.
- Toca um instrumento de sopro? Escolha a afinação dele em **Músicas → Meu instrumento é em** nas suas [preferências](/help/account-and-data#preferencias). Os acordes aparecem como você lê, e **Você lê** ocupa o lugar de **Meu capotraste**: com a banda em Dó, um trompete lê Ré. Desmarque **Você lê** para ver os acordes da banda. Vale para todas as músicas e o modo show, até você marcar de novo. Isso supõe que a cifra tenha os acordes que soam, não formas com capotraste.
- Tocar em um acorde mostra o diagrama dele para o seu instrumento: violão, ukulele ou piano. Escolha o seu, ou nenhum, em **Músicas → Diagramas de acordes** nas suas [preferências](/help/account-and-data#preferencias).
- Os acordes são escritos com letras (C D E) ou em solfejo (Do Re Mi), como você escolher em **Músicas → Nomes dos acordes** nas suas [preferências](/help/account-and-data#preferencias).

## Escrevendo uma música

Aperte o lápis ao lado do título, ou **Editar** na página da música.

![O formulário da música.](song-edit)

Preencha título, artista, quem fez a música e a letra (**Música**, **Letra**), idioma, tom, BPM, fórmula de compasso, levada, duração e tags. Adicione um link do YouTube ou Spotify para ter um pequeno player na barra de ferramentas da música. **Levada** diz à banda como contar entre os tempos: **Reta**, **Colcheias sincopadas** (1 & 2 &), **Semicolcheias sincopadas** (1 e & a) ou **Swing / shuffle**. Ela aparece ao lado da fórmula de compasso na página da música, e o metrônomo, a contagem e o clique do modo show acrescentam os tempos pequenos.

Os botões **− / +** ao lado do tom definem a transposição da banda para a música: todos a veem nesse tom, como ao mudar o **Tom** na página da música. A cifra em si não é alterada.

![O editor ChordPro.](song-edit-lyrics)

A caixa da letra usa ChordPro: coloque os acordes entre colchetes exatamente onde caem na letra, como `[G]Amazing [C]grace`. Os botões acima da caixa ajudam:

- **Acorde** marca o texto selecionado como acorde.
- **Intro, Verso, Refrão, Ponte…** inserem marcadores de seção.
- **Inserir tablatura** e **Inserir batida** adicionam uma tablatura ou um padrão de batida que pode ser tocado.
- `{hold: 16 bars, Solo de guitarra}` numa linha própria marca um ponto em que a rolagem automática do modo show fica parada, por um número de compassos (calculado pelo BPM), de segundos (`{hold: 20s}`) ou até você tocar (`{hold}`). Veja [Modo show](/help/concert-mode).
- **Prévia** mostra como a música vai ficar, e desfazer/refazer estão sempre à mão.

Seu trabalho é **salvo automaticamente** enquanto você digita.

## Histórico de edições

Cada salvamento fica guardado. Abra o **Histórico** de uma música para ver quem mudou o quê, comparar duas versões linha a linha e restaurar uma versão antiga.

## Excluindo e restaurando

Excluir uma música a move para a **Lixeira** na barra lateral. Músicas, listas de músicas, setlists e kits de imprensa na lixeira podem ser restaurados por 30 dias; depois disso, somem de vez.

## Baixando

**Baixar** em uma música entrega um arquivo ChordPro simples. Para levar tudo de uma vez, veja [Sua conta e seus dados](/help/account-and-data).

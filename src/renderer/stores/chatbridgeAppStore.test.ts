import { describe, expect, test } from 'vitest'
import { buildAppStatePrompt } from './chatbridgeAppStore'

describe('buildAppStatePrompt', () => {
  test('formats chess coaching context from compact coach fields', () => {
    const prompt = buildAppStatePrompt('chess', {
      turn: 'black',
      moveCount: 11,
      lastMove: 'a4',
      playerColor: 'black',
      opponent: 'computer',
      aiDifficulty: 'expert',
      coachStatus: 'your-turn',
      phase: 'opening',
      materialBalance: 'Material is even.',
      positionFocus: 'Prioritize development, center control, and king safety.',
      coachPrompt: 'It is your move as black. Candidate moves: Nf6, e6, bxa4.',
      moveTail: ['Bc4', 'd5', 'Bb3', 'Ba6', 'a4'],
      candidateMoves: [
        { move: 'Nf6', reason: 'Develop a piece and get closer to castling.' },
        { move: 'e6', reason: 'Fight for the center and open your pieces.' },
      ],
    })

    expect(prompt).toContain('Chess coaching context:')
    expect(prompt).toContain('coachStatus=your-turn')
    expect(prompt).toContain('Suggested candidate moves: Nf6')
    expect(prompt).toContain('Recent moves: Bc4 d5 Bb3 Ba6 a4')
    expect(prompt).not.toContain('Current FEN')
    expect(prompt).not.toContain('Move history (SAN)')
  })

  test('still produces a compact chess summary without coach fields', () => {
    const prompt = buildAppStatePrompt('chess', {
      turn: 'white',
      moveCount: 6,
      lastMove: '...c5',
      playerColor: 'white',
      opponent: 'computer',
      aiDifficulty: 'medium',
      fen: 'ignored-fen',
      moveHistory: ['e4', 'c5', 'Nf3'],
    })

    expect(prompt).toContain('Chess coaching context:')
    expect(prompt).toContain('turn=white')
    expect(prompt).not.toContain('Current FEN')
    expect(prompt).not.toContain('Move history (SAN)')
  })
})

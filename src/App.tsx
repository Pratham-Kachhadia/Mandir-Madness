import { useEffect, useMemo, useState } from 'react'
import * as mammoth from 'mammoth/mammoth.browser'
import './App.css'

type Category = 'satsang' | 'non-satsang'
type Screen = 'home' | 'new-week' | 'select-matchups' | 'play-week' | 'week-detail' | 'stats'

interface Player {
  id: string
  name: string
  photoUrl?: string
  createdAt: string
}

interface CategoryStats {
  asked: number
  correct: number
}

interface MatchupPlayerStats {
  satsang: CategoryStats
  nonSatsang: CategoryStats
}

interface QuestionAttempt {
  playerId: string
  correct: boolean
}

interface QuestionLog {
  id: string
  category: Category
  questionText: string
  answerText: string
  attempts: QuestionAttempt[]
  awardedPointToId?: string
}

interface Matchup {
  id: string
  playerAId: string
  playerBId: string
  scoreA: number
  scoreB: number
  winnerId?: string
  questionLogs: QuestionLog[]
  statsByPlayer: Record<string, MatchupPlayerStats>
}

interface WeekRecord {
  id: string
  name: string
  createdAt: string
  playerIds: string[]
  matchups: Matchup[]
  completed: boolean
}

interface PendingQuestion {
  id: string
  category: Category
  questionText: string
  answerText: string
  firstResponderId?: string
  firstResponderCorrect?: boolean
}

interface QAItem {
  questionText: string
  answerText: string
}

interface StandingsRow {
  playerId: string
  wins: number
  losses: number
  satsangAsked: number
  satsangCorrect: number
  nonSatsangAsked: number
  nonSatsangCorrect: number
}

const STORAGE_PLAYERS_KEY = 'mandir-madness-players-v1'
const STORAGE_WEEKS_KEY = 'mandir-madness-weeks-v1'
const SCORE_TO_WIN = 2

const defaultNonSatsangFallback: QAItem[] = [
  { questionText: 'What is the capital city of Australia?', answerText: 'Canberra' },
  { questionText: 'Which planet is known as the Red Planet?', answerText: 'Mars' },
  { questionText: 'Who painted the Mona Lisa?', answerText: 'Leonardo da Vinci' },
  { questionText: 'What is the largest ocean on Earth?', answerText: 'Pacific Ocean' },
  { questionText: 'In what year did the first iPhone release?', answerText: '2007' },
  { questionText: 'What is the fastest land animal?', answerText: 'Cheetah' },
  { questionText: 'What is the chemical symbol for gold?', answerText: 'Au' },
  { questionText: 'Which country has won the most FIFA World Cups?', answerText: 'Brazil' },
  { questionText: 'How many players are on a basketball team on the court at one time?', answerText: 'Five players per team' },
  { questionText: 'Who wrote the play Hamlet?', answerText: 'William Shakespeare' },
]

function safeReadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) {
      return fallback
    }
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function decodeHtml(html: string): string {
  const parser = new DOMParser()
  return parser.parseFromString(html, 'text/html').documentElement.textContent ?? html
}

function toCategoryKey(category: Category): keyof MatchupPlayerStats {
  return category === 'satsang' ? 'satsang' : 'nonSatsang'
}

function emptyPlayerStats(): MatchupPlayerStats {
  return {
    satsang: { asked: 0, correct: 0 },
    nonSatsang: { asked: 0, correct: 0 },
  }
}

function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function toPercent(correct: number, asked: number): string {
  if (asked <= 0) return '0.0%'
  return `${((correct / asked) * 100).toFixed(1)}%`
}

function dedupeQA(items: QAItem[]): QAItem[] {
  const seen = new Set<string>()
  const out: QAItem[] = []
  for (const item of items) {
    const key = item.questionText.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

interface CardStatsView {
  record: string
  totalAsked: number
  totalCorrect: number
  overallPct: string
  satsangLine: string
  nonSatsangLine: string
}

function HoloTradingCard({
  player,
  subtitle,
  stats,
  rankLabel,
  highlighted,
  onUploadPhoto,
}: {
  player: Player
  subtitle: string
  stats: CardStatsView
  rankLabel?: string
  highlighted?: boolean
  onUploadPhoto?: (file: File) => void
}) {
  const [flipped, setFlipped] = useState(false)

  return (
    <div
      role="button"
      tabIndex={0}
      className={`trading-card-shell ${highlighted ? 'highlighted' : ''}`}
      onClick={() => setFlipped((prev) => !prev)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setFlipped((prev) => !prev)
        }
      }}
      title="Click to flip card"
    >
      <div className={`trading-card ${flipped ? 'flipped' : ''}`}>
        <article className="trading-face trading-front glass">
          <div className="foil-sheen"></div>
          <div className="trading-top-row">
            <span className="rarity-tag">HOLO</span>
            {rankLabel && <span className="rank-chip">{rankLabel}</span>}
          </div>
          <div className="player-image-slot">
            {player.photoUrl ? (
              <img src={player.photoUrl} alt={player.name} className="trading-player-image" />
            ) : (
              <div className="player-image-placeholder">
                <span>PLAYER IMAGE</span>
                {onUploadPhoto && (
                  <label
                    className="upload-photo-btn"
                    onClick={(event) => event.stopPropagation()}
                  >
                    Upload from computer
                    <input
                      type="file"
                      accept="image/*"
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => {
                        event.stopPropagation()
                        const file = event.target.files?.[0]
                        if (file) {
                          onUploadPhoto(file)
                        }
                        event.currentTarget.value = ''
                      }}
                    />
                  </label>
                )}
              </div>
            )}
          </div>
          <div className="trading-player-copy">
            <strong>{player.name}</strong>
            <span>{subtitle}</span>
          </div>
          <p className="flip-hint">Tap card to flip for stats</p>
        </article>

        <article className="trading-face trading-back glass">
          <h4>{player.name}</h4>
          <ul>
            <li><span>Record</span><strong>{stats.record}</strong></li>
            <li><span>Questions Asked</span><strong>{stats.totalAsked}</strong></li>
            <li><span>Questions Correct</span><strong>{stats.totalCorrect}</strong></li>
            <li><span>Overall Accuracy</span><strong>{stats.overallPct}</strong></li>
            <li><span>Satsang</span><strong>{stats.satsangLine}</strong></li>
            <li><span>Trivia</span><strong>{stats.nonSatsangLine}</strong></li>
          </ul>
          <p className="flip-hint">Tap card to return</p>
        </article>
      </div>
    </div>
  )
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')

  const [players, setPlayers] = useState<Player[]>(() => safeReadStorage<Player[]>(STORAGE_PLAYERS_KEY, []))
  const [weeks, setWeeks] = useState<WeekRecord[]>(() => safeReadStorage<WeekRecord[]>(STORAGE_WEEKS_KEY, []))

  const [selectedWeekId, setSelectedWeekId] = useState<string | null>(null)
  const [editableWeek, setEditableWeek] = useState<WeekRecord | null>(null)

  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([])
  const [playerOrder, setPlayerOrder] = useState<string[]>([])
  const [newPlayerName, setNewPlayerName] = useState('')
  const [newPlayerPhoto, setNewPlayerPhoto] = useState('')

  const [activeWeek, setActiveWeek] = useState<WeekRecord | null>(null)
  const [activeMatchupIndex, setActiveMatchupIndex] = useState(0)
  const [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(null)
  // const [_manualMatchupMode, _setManualMatchupMode] = useState(false)
  // const [_manualMatchupA, _setManualMatchupA] = useState<string>('')
  // const [_manualMatchupB, _setManualMatchupB] = useState<string>('')
  
  // Manual matchup builder state
  const [matchupsBeingBuilt, setMatchupsBeingBuilt] = useState<Array<{ playerAId: string; playerBId: string }>>([])
  const [pendingMatchupA, setPendingMatchupA] = useState<string>('')
  const [pendingMatchupB, setPendingMatchupB] = useState<string>('')
  const [showRevealAnswer, setShowRevealAnswer] = useState(false)

  const [satsangPool, setSatsangPool] = useState<QAItem[]>([])
  const [nonSatsangPool, setNonSatsangPool] = useState<QAItem[]>([])
  const [loadingQuestions, setLoadingQuestions] = useState(true)

  useEffect(() => {
    localStorage.setItem(STORAGE_PLAYERS_KEY, JSON.stringify(players))
  }, [players])

  useEffect(() => {
    localStorage.setItem(STORAGE_WEEKS_KEY, JSON.stringify(weeks))
  }, [weeks])

  useEffect(() => {
    async function extractQAPairsFromDocx(url: string): Promise<QAItem[]> {
      const res = await fetch(url)
      const buffer = await res.arrayBuffer()
      const output = await mammoth.extractRawText({ arrayBuffer: buffer })

      const normalized = output.value
        .replace(/\r/g, '\n')
        .replace(/\s{2,}(Q\d*[:.)-]?\s*)/g, '\n$1')

      const qa: QAItem[] = []
      const qBlockRegex = /(?:^|\n)\s*(?:Q\d*[:.)-]?|Q:)\s*(.+?)(?:\n|$)([\s\S]*?)(?=(?:\n\s*(?:Q\d*[:.)-]?|Q:)\s*)|$)/gi

      for (const match of normalized.matchAll(qBlockRegex)) {
        const question = normalizeSpaces((match[1] ?? '').replace(/^Extra:\s*/i, ''))
        if (!question || !question.includes('?')) {
          continue
        }

        const block = (match[2] ?? '').split(/\n/).map((line) => normalizeSpaces(line)).filter(Boolean)
        let answer = ''

        for (const line of block) {
          if (/^(play in|series|round)\b/i.test(line)) continue
          if (/^(Q\d*[:.)-]?|Q:)\s*/i.test(line)) continue
          if (/^A:\s*/i.test(line)) {
            answer = normalizeSpaces(line.replace(/^A:\s*/i, ''))
            break
          }
          if (line.includes('?')) continue
          answer = line
          break
        }

        if (!answer) {
          const inlineA = block.find((line) => /^A:\s*/i.test(line))
          if (inlineA) {
            answer = normalizeSpaces(inlineA.replace(/^A:\s*/i, ''))
          }
        }

        if (answer) {
          qa.push({ questionText: question, answerText: answer })
        }
      }

      return dedupeQA(qa)
    }

    async function loadQuestionPools() {
      setLoadingQuestions(true)
      try {
        const satsang = await extractQAPairsFromDocx('/brand/Satsang%20Question%20Doc%202024.docx')

        let nonSatsangApi: QAItem[] = []
        try {
          const apiRes = await fetch('https://opentdb.com/api.php?amount=60&type=multiple')
          if (apiRes.ok) {
            const payload = (await apiRes.json()) as { results?: { question: string; correct_answer: string }[] }
            nonSatsangApi = (payload.results ?? []).map((item) => ({
              questionText: decodeHtml(item.question),
              answerText: decodeHtml(item.correct_answer),
            }))
          }
        } catch {
          nonSatsangApi = []
        }

        const tourneyDoc = await extractQAPairsFromDocx('/brand/Tourney%20Questions%20Finalized%20(1)%20(1).docx')
        const mergedNonSatsang = dedupeQA([...nonSatsangApi, ...tourneyDoc, ...defaultNonSatsangFallback])

        setSatsangPool(satsang)
        setNonSatsangPool(mergedNonSatsang)
      } catch {
        setSatsangPool([])
        setNonSatsangPool(defaultNonSatsangFallback)
      } finally {
        setLoadingQuestions(false)
      }
    }

    void loadQuestionPools()
  }, [])

  const playerMap = useMemo(() => {
    const map = new Map<string, Player>()
    for (const player of players) {
      map.set(player.id, player)
    }
    return map
  }, [players])

  const standings = useMemo(() => {
    const base: Record<string, StandingsRow> = {}

    for (const player of players) {
      base[player.id] = {
        playerId: player.id,
        wins: 0,
        losses: 0,
        satsangAsked: 0,
        satsangCorrect: 0,
        nonSatsangAsked: 0,
        nonSatsangCorrect: 0,
      }
    }

    for (const week of weeks) {
      for (const matchup of week.matchups) {
        const loserId =
          matchup.winnerId && matchup.winnerId === matchup.playerAId ? matchup.playerBId : matchup.playerAId

        if (matchup.winnerId) {
          base[matchup.winnerId] ??= {
            playerId: matchup.winnerId,
            wins: 0,
            losses: 0,
            satsangAsked: 0,
            satsangCorrect: 0,
            nonSatsangAsked: 0,
            nonSatsangCorrect: 0,
          }
          base[loserId] ??= {
            playerId: loserId,
            wins: 0,
            losses: 0,
            satsangAsked: 0,
            satsangCorrect: 0,
            nonSatsangAsked: 0,
            nonSatsangCorrect: 0,
          }
          base[matchup.winnerId].wins += 1
          base[loserId].losses += 1
        }

        for (const [playerId, stat] of Object.entries(matchup.statsByPlayer)) {
          base[playerId] ??= {
            playerId,
            wins: 0,
            losses: 0,
            satsangAsked: 0,
            satsangCorrect: 0,
            nonSatsangAsked: 0,
            nonSatsangCorrect: 0,
          }
          base[playerId].satsangAsked += stat.satsang.asked
          base[playerId].satsangCorrect += stat.satsang.correct
          base[playerId].nonSatsangAsked += stat.nonSatsang.asked
          base[playerId].nonSatsangCorrect += stat.nonSatsang.correct
        }
      }
    }

    return Object.values(base).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins
      if (a.losses !== b.losses) return a.losses - b.losses
      return (playerMap.get(a.playerId)?.name ?? '').localeCompare(playerMap.get(b.playerId)?.name ?? '')
    })
  }, [weeks, players, playerMap])

  function addNewPlayer() {
    const name = newPlayerName.trim()
    if (!name) {
      return
    }

    const player: Player = {
      id: crypto.randomUUID(),
      name,
      photoUrl: newPlayerPhoto.trim() || undefined,
      createdAt: new Date().toISOString(),
    }

    setPlayers((prev) => [...prev, player])
    setSelectedPlayers((prev) => [...prev, player.id])
    setPlayerOrder((prev) => [...prev, player.id])
    setNewPlayerName('')
    setNewPlayerPhoto('')
  }

  function togglePlayer(playerId: string) {
    const exists = selectedPlayers.includes(playerId)
    const newSelected = exists ? selectedPlayers.filter((id) => id !== playerId) : [...selectedPlayers, playerId]
    setSelectedPlayers(newSelected)

    const newOrder = exists ? playerOrder.filter((id) => id !== playerId) : [...playerOrder, playerId]
    setPlayerOrder(newOrder)
  }

  function deletePlayer(playerId: string) {
    const playerName = playerMap.get(playerId)?.name ?? 'Unknown'
    const confirm = window.confirm(`Delete player "${playerName}" and all their stats?`)
    if (!confirm) return

    setPlayers((prev) => prev.filter((p) => p.id !== playerId))
    setSelectedPlayers((prev) => prev.filter((id) => id !== playerId))
    setPlayerOrder((prev) => prev.filter((id) => id !== playerId))
    setWeeks((prev) =>
      prev.map((week) => ({
        ...week,
        matchups: week.matchups.filter(
          (m) => m.playerAId !== playerId && m.playerBId !== playerId,
        ),
      })),
    )
  }

  function uploadPlayerPhoto(playerId: string, file: File) {
    if (!file.type.startsWith('image/')) {
      alert('Please select a valid image file.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const imageData = typeof reader.result === 'string' ? reader.result : ''
      if (!imageData) return

      setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, photoUrl: imageData } : p)))
    }
    reader.readAsDataURL(file)
  }

  function startNewWeek() {
    if (selectedPlayers.length < 2) {
      return
    }

    const week: WeekRecord = {
      id: crypto.randomUUID(),
      name: `Week ${weeks.length + 1}`,
      createdAt: new Date().toISOString(),
      playerIds: [...selectedPlayers],
      matchups: [],
      completed: false,
    }

    setActiveWeek(week)
    setMatchupsBeingBuilt([])
    setPendingMatchupA('')
    setPendingMatchupB('')
    setActiveMatchupIndex(0)
    setPendingQuestion(null)
    setScreen('select-matchups')
  }

  function addManualMatchupToBuild() {
    if (!pendingMatchupA || !pendingMatchupB) {
      alert('Please select both players for the matchup')
      return
    }

    if (pendingMatchupA === pendingMatchupB) {
      alert('Please select two different players')
      return
    }

    setMatchupsBeingBuilt((prev) => [...prev, { playerAId: pendingMatchupA, playerBId: pendingMatchupB }])
    setPendingMatchupA('')
    setPendingMatchupB('')
  }

  function removeMatchupFromBuild(index: number) {
    setMatchupsBeingBuilt((prev) => prev.filter((_, i) => i !== index))
  }
  function startWeekWithManualMatchups() {
    if (!activeWeek || matchupsBeingBuilt.length === 0) {
      alert('Please create at least one matchup')
      return
    }

    const updatedWeek: WeekRecord = {
      ...activeWeek,
      matchups: matchupsBeingBuilt.map((pair) => ({
        id: crypto.randomUUID(),
        playerAId: pair.playerAId,
        playerBId: pair.playerBId,
        scoreA: 0,
        scoreB: 0,
        winnerId: undefined,
        questionLogs: [],
        statsByPlayer: {
          [pair.playerAId]: emptyPlayerStats(),
          [pair.playerBId]: emptyPlayerStats(),
        },
      })),
    }

    setActiveWeek(updatedWeek)
    setActiveMatchupIndex(0)
    setPendingQuestion(null)
    setShowRevealAnswer(false)
    setScreen('play-week')
  }

  async function refillNonSatsangIfNeeded() {
    if (nonSatsangPool.length > 15) {
      return
    }

    try {
      const apiRes = await fetch('https://opentdb.com/api.php?amount=35&type=multiple')
      if (!apiRes.ok) {
        return
      }
      const payload = (await apiRes.json()) as { results?: { question: string; correct_answer: string }[] }
      const fetched = (payload.results ?? []).map((item) => ({
        questionText: decodeHtml(item.question),
        answerText: decodeHtml(item.correct_answer),
      }))

      setNonSatsangPool((prev) => dedupeQA([...prev, ...fetched]))
    } catch {
      // ignore refill failures
    }
  }

  function askQuestion(category: Category) {
    if (!activeWeek) {
      return
    }

    const pool = category === 'satsang' ? satsangPool : nonSatsangPool
    if (pool.length === 0) {
      return
    }

    const index = Math.floor(Math.random() * pool.length)
    const selectedQuestion = pool[index]

    if (category === 'satsang') {
      setSatsangPool((prev) => prev.filter((_, idx) => idx !== index))
    } else {
      setNonSatsangPool((prev) => prev.filter((_, idx) => idx !== index))
      void refillNonSatsangIfNeeded()
    }

    setShowRevealAnswer(false)

    setPendingQuestion({
      id: crypto.randomUUID(),
      category,
      questionText: selectedQuestion.questionText,
      answerText: selectedQuestion.answerText,
    })
  }

  function registerQuestionResult(attempts: QuestionAttempt[], pointWinnerId?: string) {
    if (!activeWeek || !pendingQuestion) {
      return
    }

    setActiveWeek((prev) => {
      if (!prev) {
        return prev
      }

      const matchup = prev.matchups[activeMatchupIndex]
      if (!matchup) {
        return prev
      }

      const updatedMatchup: Matchup = {
        ...matchup,
        questionLogs: [
          ...matchup.questionLogs,
          {
            id: pendingQuestion.id,
            category: pendingQuestion.category,
            questionText: pendingQuestion.questionText,
            answerText: pendingQuestion.answerText,
            attempts,
            awardedPointToId: pointWinnerId,
          },
        ],
        statsByPlayer: {
          ...matchup.statsByPlayer,
        },
      }

      for (const attempt of attempts) {
        const playerStats = updatedMatchup.statsByPlayer[attempt.playerId] ?? emptyPlayerStats()
        const key = toCategoryKey(pendingQuestion.category)
        updatedMatchup.statsByPlayer[attempt.playerId] = {
          ...playerStats,
          [key]: {
            asked: playerStats[key].asked + 1,
            correct: playerStats[key].correct + (attempt.correct ? 1 : 0),
          },
        }
      }

      if (pointWinnerId) {
        if (pointWinnerId === matchup.playerAId) {
          updatedMatchup.scoreA += 1
        }
        if (pointWinnerId === matchup.playerBId) {
          updatedMatchup.scoreB += 1
        }
      }

      if (updatedMatchup.scoreA >= SCORE_TO_WIN) {
        updatedMatchup.winnerId = updatedMatchup.playerAId
      }
      if (updatedMatchup.scoreB >= SCORE_TO_WIN) {
        updatedMatchup.winnerId = updatedMatchup.playerBId
      }

      const nextMatchups = [...prev.matchups]
      nextMatchups[activeMatchupIndex] = updatedMatchup

      return {
        ...prev,
        matchups: nextMatchups,
      }
    })

    setShowRevealAnswer(false)
    setPendingQuestion(null)
  }

  function resolveFirstResponder(playerId: string) {
    setPendingQuestion((prev) => (prev ? { ...prev, firstResponderId: playerId } : prev))
  }

  function firstResponderOutcome(correct: boolean) {
    if (!activeWeek || !pendingQuestion?.firstResponderId) {
      return
    }

    const matchup = activeWeek.matchups[activeMatchupIndex]
    const otherId =
      pendingQuestion.firstResponderId === matchup.playerAId ? matchup.playerBId : matchup.playerAId

    if (correct) {
      registerQuestionResult([{ playerId: pendingQuestion.firstResponderId, correct: true }], pendingQuestion.firstResponderId)
      return
    }

    setPendingQuestion((prev) => (prev ? { ...prev, firstResponderCorrect: false } : prev))

    if (!otherId) {
      registerQuestionResult([{ playerId: pendingQuestion.firstResponderId, correct: false }])
    }
  }

  function secondResponderOutcome(correct: boolean) {
    if (!activeWeek || !pendingQuestion?.firstResponderId) {
      return
    }

    const matchup = activeWeek.matchups[activeMatchupIndex]
    const otherId =
      pendingQuestion.firstResponderId === matchup.playerAId ? matchup.playerBId : matchup.playerAId

    const attempts: QuestionAttempt[] = [
      { playerId: pendingQuestion.firstResponderId, correct: false },
      { playerId: otherId, correct },
    ]

    registerQuestionResult(attempts, correct ? otherId : undefined)
  }

  function noBuzzNoPoints() {
    if (!pendingQuestion) {
      return
    }
    registerQuestionResult([])
  }

  function finalizeCurrentMatchup() {
    if (!activeWeek) {
      return
    }

    const matchup = activeWeek.matchups[activeMatchupIndex]
    if (!matchup?.winnerId) {
      return
    }

    const isLast = activeMatchupIndex >= activeWeek.matchups.length - 1

    if (isLast) {
      const completedWeek: WeekRecord = {
        ...activeWeek,
        completed: true,
      }

      setWeeks((prev) => [completedWeek, ...prev])
      setSelectedWeekId(completedWeek.id)
      setEditableWeek(completedWeek)
      setActiveWeek(null)
      setPendingQuestion(null)
      setShowRevealAnswer(false)
      setSelectedPlayers([])
      setPlayerOrder([])
      setScreen('week-detail')
      return
    }

    setActiveMatchupIndex((prev) => prev + 1)
    setPendingQuestion(null)
    setShowRevealAnswer(false)
  }

  function openWeekDetails(weekId: string) {
    const week = weeks.find((item) => item.id === weekId)
    if (!week) {
      return
    }
    setSelectedWeekId(weekId)
    setEditableWeek(structuredClone(week))
    setScreen('week-detail')
  }

  function deleteWeek(weekId: string) {
    const week = weeks.find((item) => item.id === weekId)
    if (!week) {
      return
    }

    const confirmDelete = window.confirm(`Delete ${week.name} and all saved matchup data?`)
    if (!confirmDelete) {
      return
    }

    setWeeks((prev) => prev.filter((item) => item.id !== weekId))

    if (selectedWeekId === weekId) {
      setSelectedWeekId(null)
      setEditableWeek(null)
    }
  }

  function saveWeekOverrides() {
    if (!editableWeek || !selectedWeekId) {
      return
    }

    setWeeks((prev) => prev.map((week) => (week.id === selectedWeekId ? editableWeek : week)))
  }

  const _pairPreview = useMemo(() => {
    const pairs: Array<{ aId: string; bId: string }> = []
    for (let i = 0; i + 1 < playerOrder.length; i += 2) {
      pairs.push({ aId: playerOrder[i], bId: playerOrder[i + 1] })
    }
    return pairs
  }, [playerOrder])

  const _byePlayerId = playerOrder.length % 2 === 1 ? playerOrder[playerOrder.length - 1] : null
  const activeMatchup = activeWeek?.matchups[activeMatchupIndex]
  const leftPlayer = activeMatchup ? playerMap.get(activeMatchup.playerAId) : undefined
  const rightPlayer = activeMatchup ? playerMap.get(activeMatchup.playerBId) : undefined

  const matchupCardStats = useMemo(() => {
    if (!activeMatchup) {
      return { left: null, right: null } as const
    }

    const leftStats = activeMatchup.statsByPlayer[activeMatchup.playerAId] ?? emptyPlayerStats()
    const rightStats = activeMatchup.statsByPlayer[activeMatchup.playerBId] ?? emptyPlayerStats()

    const toCard = (stats: MatchupPlayerStats, wins: number, losses: number): CardStatsView => {
      const totalAsked = stats.satsang.asked + stats.nonSatsang.asked
      const totalCorrect = stats.satsang.correct + stats.nonSatsang.correct
      return {
        record: `${wins}-${losses}`,
        totalAsked,
        totalCorrect,
        overallPct: toPercent(totalCorrect, totalAsked),
        satsangLine: `${stats.satsang.correct}/${stats.satsang.asked} (${toPercent(stats.satsang.correct, stats.satsang.asked)})`,
        nonSatsangLine: `${stats.nonSatsang.correct}/${stats.nonSatsang.asked} (${toPercent(stats.nonSatsang.correct, stats.nonSatsang.asked)})`,
      }
    }

    return {
      left: toCard(leftStats, activeMatchup.scoreA, activeMatchup.scoreB),
      right: toCard(rightStats, activeMatchup.scoreB, activeMatchup.scoreA),
    } as const
  }, [activeMatchup])

  const standingsCards = useMemo(() => {
    return standings.map((row, index) => {
      const totalAsked = row.satsangAsked + row.nonSatsangAsked
      const totalCorrect = row.satsangCorrect + row.nonSatsangCorrect
      return {
        rank: index + 1,
        playerId: row.playerId,
        stats: {
          record: `${row.wins}-${row.losses}`,
          totalAsked,
          totalCorrect,
          overallPct: toPercent(totalCorrect, totalAsked),
          satsangLine: `${row.satsangCorrect}/${row.satsangAsked} (${toPercent(row.satsangCorrect, row.satsangAsked)})`,
          nonSatsangLine: `${row.nonSatsangCorrect}/${row.nonSatsangAsked} (${toPercent(row.nonSatsangCorrect, row.nonSatsangAsked)})`,
        } satisfies CardStatsView,
      }
    })
  }, [standings])

  const selectedWeek = weeks.find((week) => week.id === selectedWeekId) ?? null

  const logoPrimary = '/brand/Full%20color%20and%20BAPS%20logo%20-%20MM%20Logo.png'
  const logoCircle = '/brand/Circle%20MM%20Logo.png'

  return (
    <div className="app-shell">
      <header className="topbar glass">
        <div className="brand">
          <img src={logoCircle} alt="Mandir Madness" className="brand-mark" />
          <div>
            <h1>Mandir Madness</h1>
            <p>Regular Season Matchup Manager</p>
          </div>
        </div>

        <nav className="top-actions">
          <button className="btn ghost" onClick={() => setScreen('home')}>
            Home
          </button>
          <button className="btn ghost" onClick={() => setScreen('stats')}>
            Stats
          </button>
          <button className="btn accent" onClick={() => setScreen('new-week')}>
            Start New Week
          </button>
        </nav>
      </header>

      {screen === 'home' && (
        <main className="view-grid">
          <section className="glass card">
            <h2>Season Weeks</h2>
            {weeks.length === 0 ? (
              <div className="empty-state">
                <p>No weeks have been logged yet.</p>
                <button className="btn accent" onClick={() => setScreen('new-week')}>
                  Start the First Week
                </button>
              </div>
            ) : (
              <ul className="week-list">
                {weeks.map((week) => (
                  <li key={week.id} className="week-row">
                    <div>
                      <h3>{week.name}</h3>
                      <p>{new Date(week.createdAt).toLocaleDateString()}</p>
                    </div>
                    <div className="week-actions">
                      <button className="btn" onClick={() => openWeekDetails(week.id)}>
                        Open Week
                      </button>
                      <button className="btn-mini delete" onClick={() => deleteWeek(week.id)} title="Delete week">
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="glass card highlight">
            <img src={logoPrimary} alt="Mandir Madness Logo" className="hero-logo" />
            <h2>Quick Actions</h2>
            <p>Launch weekly matchups, view historical outcomes, and adjust logged stats.</p>
            <div className="action-row">
              <button className="btn accent" onClick={() => setScreen('new-week')}>
                New Week Setup
              </button>
              <button className="btn" onClick={() => setScreen('stats')}>
                View Cumulative Stats
              </button>
            </div>
          </section>
        </main>
      )}

      {screen === 'new-week' && (
        <main className="view-stack">
          <section className="glass card">
            <h2>1) Select Players Present This Week</h2>
            <p className="muted">Select returning players, then add any new contestants.</p>
            <div className="player-list-grid">
              {players.map((player) => (
                <div key={player.id} className="player-item glass">
                  <label className="check-pill-wrap">
                    <input
                      type="checkbox"
                      checked={selectedPlayers.includes(player.id)}
                      onChange={() => togglePlayer(player.id)}
                    />
                    <span>{player.name}</span>
                  </label>
                  <button className="btn-mini delete" onClick={() => deletePlayer(player.id)} title="Delete player">
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="new-player-row">
              <input
                placeholder="New player name"
                value={newPlayerName}
                onChange={(event) => setNewPlayerName(event.target.value)}
              />
              <input
                placeholder="Optional photo URL"
                value={newPlayerPhoto}
                onChange={(event) => setNewPlayerPhoto(event.target.value)}
              />
              <button className="btn" onClick={addNewPlayer}>
                Add Player
              </button>
            </div>
          </section>

          <section className="glass card">
            <h2>2) Ready to Create Matchups?</h2>
            <p className="muted">You've selected {selectedPlayers.length} players. Click below to manually create your matchups.</p>

            <button 
              className="btn accent" 
              disabled={selectedPlayers.length < 2} 
              onClick={startNewWeek}
              style={{ marginTop: '0.8rem' }}
            >
              → Create Matchups Manually
            </button>
          </section>
        </main>
      )}

      {screen === 'select-matchups' && activeWeek && (
        <main className="view-stack">
          <section className="glass card">
            <h2>⚔️ Build Your Matchups</h2>
            <p className="muted">Manually select which players will face each other this week.</p>

            <div style={{ marginTop: '1.2rem' }}>
              <h3>Add a Matchup</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.3fr', gap: '0.6rem', marginBottom: '1.2rem' }}>
                <select
                  value={pendingMatchupA}
                  onChange={(e) => setPendingMatchupA(e.target.value)}
                  className="glass"
                >
                  <option value="">Player A</option>
                  {selectedPlayers.map((playerId) => (
                    <option key={playerId} value={playerId}>
                      {playerMap.get(playerId)?.name}
                    </option>
                  ))}
                </select>
                <select
                  value={pendingMatchupB}
                  onChange={(e) => setPendingMatchupB(e.target.value)}
                  className="glass"
                >
                  <option value="">Player B</option>
                  {selectedPlayers.map((playerId) => (
                    <option key={playerId} value={playerId}>
                      {playerMap.get(playerId)?.name}
                    </option>
                  ))}
                </select>
                <button className="btn accent" onClick={addManualMatchupToBuild} style={{ width: '100%' }}>
                  +
                </button>
              </div>

              {matchupsBeingBuilt.length > 0 && (
                <div>
                  <h3>Matchups ({matchupsBeingBuilt.length})</h3>
                  <div style={{ display: 'grid', gap: '0.5rem', marginBottom: '1rem' }}>
                    {matchupsBeingBuilt.map((matchup, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '0.7rem',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          borderRadius: '10px',
                          background: 'rgba(255, 255, 255, 0.03)',
                        }}
                      >
                        <span>
                          M{idx + 1}: <strong>{playerMap.get(matchup.playerAId)?.name}</strong> vs{' '}
                          <strong>{playerMap.get(matchup.playerBId)?.name}</strong>
                        </span>
                        <button
                          className="btn-mini delete"
                          onClick={() => removeMatchupFromBuild(idx)}
                          title="Remove matchup"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="action-row">
              <button className="btn ghost" onClick={() => setScreen('new-week')}>
                ← Back
              </button>
              <button
                className="btn accent"
                disabled={matchupsBeingBuilt.length === 0}
                onClick={startWeekWithManualMatchups}
              >
                Start Week ({matchupsBeingBuilt.length} matchups)
              </button>
            </div>
          </section>
        </main>
      )}

      {screen === 'play-week' && activeWeek && activeMatchup && leftPlayer && rightPlayer && (
        <main className="court-page">
          <section className="nba-scoreboard glass">
            <div className="score-team left">
              <span className="score-team-tag">HOME</span>
              <span className="score-team-name">{leftPlayer.name}</span>
              <span className="score-team-value">{activeMatchup.scoreA}</span>
            </div>
            <div className="score-center-panel">
              <span className="score-matchup-state">{activeWeek.name}</span>
              <strong>Matchup {activeMatchupIndex + 1} / {activeWeek.matchups.length}</strong>
              <div className="score-status-row">
                <span className={`score-status-light ${pendingQuestion ? 'live' : 'idle'}`}></span>
                <span>{pendingQuestion ? 'LIVE POSSESSION' : 'TIP-OFF READY'}</span>
              </div>
              <span>Race to {SCORE_TO_WIN}</span>
            </div>
            <div className="score-team right">
              <span className="score-team-tag">AWAY</span>
              <span className="score-team-name">{rightPlayer.name}</span>
              <span className="score-team-value">{activeMatchup.scoreB}</span>
            </div>
          </section>

          <section className="court-world matchup-world">
            <div className="matchup-jumbotron-wrap">
              <div className="jumbotron-shell">
              <div className={`jumbotron-screen ${pendingQuestion ? 'live' : ''}`}>
                <div className="jumbotron-rig"></div>
                <div className="jumbotron-face front">
                  {pendingQuestion ? (
                    <>
                      <div className="jumbotron-header-row">
                        <span className="jumbotron-badge">{pendingQuestion.category === 'satsang' ? '🙏 SATSANG' : '🧠 TRIVIA'}</span>
                        <button className="btn-reveal mini" onClick={() => setShowRevealAnswer((prev) => !prev)}>
                          {showRevealAnswer ? 'Hide Answer' : 'Show Answer'}
                        </button>
                      </div>
                      <p className="jumbotron-question">{pendingQuestion.questionText}</p>
                      {showRevealAnswer && (
                        <div className="jumbotron-answer">
                          Answer: {pendingQuestion.answerText}
                        </div>
                      )}
                    </>
                  ) : activeMatchup.winnerId ? (
                    <>
                      <span className="jumbotron-badge victory">Final Bucket</span>
                      <p className="jumbotron-question">{playerMap.get(activeMatchup.winnerId)?.name} wins the matchup.</p>
                    </>
                  ) : (
                    <>
                      <span className="jumbotron-badge idle">Jumbotron Ready</span>
                      <p className="jumbotron-question">Select a question category to light up center court.</p>
                    </>
                  )}
                </div>
                <div className="jumbotron-face side"></div>
              </div>
            </div>
            </div>

            <div className="matchup-court-frame">
              <div className="court-sky-glow"></div>
              <div className="matchup-court-surface">
                <div className="court-floor">
                  <img src={logoCircle} alt="Mandir Madness Court Logo" className="court-center-logo" />
                  <div className="court-paint left"></div>
                  <div className="court-paint right"></div>
                  <div className="midcourt-line"></div>
                  <div className="three-line left"></div>
                  <div className="three-line right"></div>
                  <div className="free-throw-circle left"></div>
                  <div className="free-throw-circle right"></div>
                </div>
              </div>
            </div>

            <div className="matchup-cards-deck">
              {matchupCardStats.left && (
                <HoloTradingCard
                  player={leftPlayer}
                  subtitle="Home Player"
                  stats={matchupCardStats.left}
                  highlighted={activeMatchup.winnerId === leftPlayer.id}
                  onUploadPhoto={(file) => uploadPlayerPhoto(leftPlayer.id, file)}
                />
              )}

              {matchupCardStats.right && (
                <HoloTradingCard
                  player={rightPlayer}
                  subtitle="Away Player"
                  stats={matchupCardStats.right}
                  highlighted={activeMatchup.winnerId === rightPlayer.id}
                  onUploadPhoto={(file) => uploadPlayerPhoto(rightPlayer.id, file)}
                />
              )}
            </div>

            <div className="matchup-actions">
              {!pendingQuestion && !activeMatchup.winnerId && (
                <div className="court-control-deck glass">
                  <button className="btn-court satsang" onClick={() => askQuestion('satsang')} disabled={loadingQuestions || satsangPool.length === 0}>
                    🙏 Throw a Satsang Possession
                  </button>
                  <button className="btn-court trivia" onClick={() => askQuestion('non-satsang')} disabled={loadingQuestions || nonSatsangPool.length === 0}>
                    🧠 Throw a Trivia Possession
                  </button>
                </div>
              )}

              {pendingQuestion && !pendingQuestion.firstResponderId && (
                <div className="court-ref-panel glass">
                  <button className="ref-action left" onClick={() => resolveFirstResponder(activeMatchup.playerAId)}>
                    {leftPlayer.name} buzzed first
                  </button>
                  <button className="ref-action neutral" onClick={noBuzzNoPoints}>
                    No buzz / dead ball
                  </button>
                  <button className="ref-action right" onClick={() => resolveFirstResponder(activeMatchup.playerBId)}>
                    {rightPlayer.name} buzzed first
                  </button>
                </div>
              )}

              {pendingQuestion && pendingQuestion.firstResponderId && pendingQuestion.firstResponderCorrect === undefined && (
                <div className="court-ref-panel glass single-state">
                  <div className="ref-copy">
                    <strong>{playerMap.get(pendingQuestion.firstResponderId)?.name}</strong>
                    <span>Did they score the possession?</span>
                  </div>
                  <div className="ref-button-row">
                    <button className="ref-result make" onClick={() => firstResponderOutcome(true)}>
                      ✅ Made the shot
                    </button>
                    <button className="ref-result miss" onClick={() => firstResponderOutcome(false)}>
                      ❌ Missed
                    </button>
                  </div>
                </div>
              )}

              {pendingQuestion && pendingQuestion.firstResponderCorrect === false && (
                <div className="court-ref-panel glass single-state">
                  <div className="ref-copy">
                    <strong>
                      {playerMap.get(
                        pendingQuestion.firstResponderId === activeMatchup.playerAId ? activeMatchup.playerBId : activeMatchup.playerAId,
                      )?.name}
                    </strong>
                    <span>Second-chance possession.</span>
                  </div>
                  <div className="ref-button-row">
                    <button className="ref-result make" onClick={() => secondResponderOutcome(true)}>
                      ✅ Bucket
                    </button>
                    <button className="ref-result miss" onClick={() => secondResponderOutcome(false)}>
                      ❌ Empty trip
                    </button>
                  </div>
                </div>
              )}

              {activeMatchup.winnerId && (
                <div className="court-victory-banner glass">
                  <div>
                    <span className="victory-kicker">Matchup winner</span>
                    <strong>{playerMap.get(activeMatchup.winnerId)?.name}</strong>
                  </div>
                  <button className="btn accent" onClick={finalizeCurrentMatchup}>
                    {activeMatchupIndex === activeWeek.matchups.length - 1 ? '🏁 Finish Week' : '⏭️ Next Matchup'}
                  </button>
                </div>
              )}
              </div>
          </section>
        </main>
      )}

      {screen === 'week-detail' && editableWeek && (
        <main className="view-stack">
          <section className="glass card">
            <h2>{editableWeek.name} Details</h2>
            <p className="muted">Review outcomes, see asked questions, and manually override stats.</p>

            <div className="action-row">
              <button className="btn" onClick={saveWeekOverrides}>
                Save Overrides
              </button>
              {selectedWeek && (
                <button className="btn ghost" onClick={() => setEditableWeek(structuredClone(selectedWeek))}>
                  Revert Unsaved Edits
                </button>
              )}
            </div>

            <div className="week-details-grid">
              {editableWeek.matchups.map((matchup) => {
                const a = playerMap.get(matchup.playerAId)
                const b = playerMap.get(matchup.playerBId)

                return (
                  <article key={matchup.id} className="glass mini-card">
                    <h3>
                      {a?.name} vs {b?.name}
                    </h3>

                    <div className="override-grid">
                      <label>
                        Winner
                        <select
                          value={matchup.winnerId ?? ''}
                          onChange={(event) => {
                            const value = event.target.value
                            setEditableWeek((prev) => {
                              if (!prev) return prev
                              return {
                                ...prev,
                                matchups: prev.matchups.map((m) =>
                                  m.id === matchup.id ? { ...m, winnerId: value || undefined } : m,
                                ),
                              }
                            })
                          }}
                        >
                          <option value="">No winner</option>
                          <option value={matchup.playerAId}>{a?.name}</option>
                          <option value={matchup.playerBId}>{b?.name}</option>
                        </select>
                      </label>

                      {[matchup.playerAId, matchup.playerBId].map((pid) => {
                        const pname = playerMap.get(pid)?.name ?? 'Unknown'
                        const stats = matchup.statsByPlayer[pid] ?? emptyPlayerStats()

                        return (
                          <div key={pid} className="stat-box">
                            <h4>{pname}</h4>
                            <label>
                              Satsang Asked
                              <input
                                type="number"
                                min={0}
                                value={stats.satsang.asked}
                                onChange={(event) => {
                                  const value = Number(event.target.value || 0)
                                  setEditableWeek((prev) => {
                                    if (!prev) return prev
                                    return {
                                      ...prev,
                                      matchups: prev.matchups.map((m) => {
                                        if (m.id !== matchup.id) return m
                                        return {
                                          ...m,
                                          statsByPlayer: {
                                            ...m.statsByPlayer,
                                            [pid]: {
                                              ...stats,
                                              satsang: {
                                                ...stats.satsang,
                                                asked: value,
                                              },
                                            },
                                          },
                                        }
                                      }),
                                    }
                                  })
                                }}
                              />
                            </label>
                            <label>
                              Satsang Correct
                              <input
                                type="number"
                                min={0}
                                value={stats.satsang.correct}
                                onChange={(event) => {
                                  const value = Number(event.target.value || 0)
                                  setEditableWeek((prev) => {
                                    if (!prev) return prev
                                    return {
                                      ...prev,
                                      matchups: prev.matchups.map((m) => {
                                        if (m.id !== matchup.id) return m
                                        return {
                                          ...m,
                                          statsByPlayer: {
                                            ...m.statsByPlayer,
                                            [pid]: {
                                              ...stats,
                                              satsang: {
                                                ...stats.satsang,
                                                correct: value,
                                              },
                                            },
                                          },
                                        }
                                      }),
                                    }
                                  })
                                }}
                              />
                            </label>
                            <label>
                              Non-Satsang Asked
                              <input
                                type="number"
                                min={0}
                                value={stats.nonSatsang.asked}
                                onChange={(event) => {
                                  const value = Number(event.target.value || 0)
                                  setEditableWeek((prev) => {
                                    if (!prev) return prev
                                    return {
                                      ...prev,
                                      matchups: prev.matchups.map((m) => {
                                        if (m.id !== matchup.id) return m
                                        return {
                                          ...m,
                                          statsByPlayer: {
                                            ...m.statsByPlayer,
                                            [pid]: {
                                              ...stats,
                                              nonSatsang: {
                                                ...stats.nonSatsang,
                                                asked: value,
                                              },
                                            },
                                          },
                                        }
                                      }),
                                    }
                                  })
                                }}
                              />
                            </label>
                            <label>
                              Non-Satsang Correct
                              <input
                                type="number"
                                min={0}
                                value={stats.nonSatsang.correct}
                                onChange={(event) => {
                                  const value = Number(event.target.value || 0)
                                  setEditableWeek((prev) => {
                                    if (!prev) return prev
                                    return {
                                      ...prev,
                                      matchups: prev.matchups.map((m) => {
                                        if (m.id !== matchup.id) return m
                                        return {
                                          ...m,
                                          statsByPlayer: {
                                            ...m.statsByPlayer,
                                            [pid]: {
                                              ...stats,
                                              nonSatsang: {
                                                ...stats.nonSatsang,
                                                correct: value,
                                              },
                                            },
                                          },
                                        }
                                      }),
                                    }
                                  })
                                }}
                              />
                            </label>
                          </div>
                        )
                      })}
                    </div>

                    <h4>Questions Asked</h4>
                    {matchup.questionLogs.length === 0 ? (
                      <p className="muted">No questions logged.</p>
                    ) : (
                      <ul className="question-list">
                        {matchup.questionLogs.map((q) => (
                          <li key={q.id}>
                            <strong>{q.category}</strong>: {q.questionText}
                            <div className="muted">Answer: {q.answerText}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                )
              })}
            </div>
          </section>
        </main>
      )}

      {screen === 'stats' && (
        <main className="view-stack">
          <section className="glass card">
            <h2>Standings Trading Cards</h2>
            <p className="muted">Cards are ranked best to least based on record. Tap any card to flip and view full stats.</p>
            <div className="stats-trading-grid">
              {standingsCards.map((row) => {
                const player = playerMap.get(row.playerId)
                if (!player) return null

                return (
                  <HoloTradingCard
                    key={row.playerId}
                    player={player}
                    subtitle="Season Standings"
                    stats={row.stats}
                    rankLabel={`#${row.rank}`}
                    highlighted={row.rank === 1}
                    onUploadPhoto={(file) => uploadPlayerPhoto(player.id, file)}
                  />
                )
              })}
            </div>
          </section>

          <section className="glass card">
            <h2>Week-by-Week Breakdown</h2>
            <div className="week-breakdown">
              {weeks.map((week) => (
                <article key={week.id} className="mini-card glass">
                  <h3>{week.name}</h3>
                  <p>{new Date(week.createdAt).toLocaleDateString()}</p>
                  {week.matchups.map((m) => {
                    const a = playerMap.get(m.playerAId)?.name ?? 'Unknown'
                    const b = playerMap.get(m.playerBId)?.name ?? 'Unknown'
                    const winner = playerMap.get(m.winnerId ?? '')?.name ?? 'TBD'

                    return (
                      <p key={m.id}>
                        {a} vs {b} — Winner: {winner}
                      </p>
                    )
                  })}
                </article>
              ))}
            </div>
          </section>
        </main>
      )}
    </div>
  )
}

export default App

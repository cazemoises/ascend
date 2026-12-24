import { lazy } from 'react'
import { BrowserRouter, Navigate, type Params, Route, Routes, useLocation, useParams } from 'react-router-dom'

import { AuthProvider } from './auth/AuthContext'
import { RequireAuth, RequireTeacher } from './auth/RequireAuth'
import { useAuth } from './auth/useAuth'
import { BASE } from './lib/base'
import { AppLayout } from './components/AppLayout'
import { ChallengeList } from './pages/ChallengeList'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'

// The panel and the challenge list are where people land; every other page is
// downloaded when it's opened.
const ChallengeEditPage = lazy(() => import('./pages/ChallengeEditPage').then((m) => ({ default: m.ChallengeEditPage })))
const ClassesPage = lazy(() => import('./pages/ClassesPage').then((m) => ({ default: m.ClassesPage })))
const CourseEditPage = lazy(() => import('./pages/CourseEditPage').then((m) => ({ default: m.CourseEditPage })))
const CourseLessonEditPage = lazy(() => import('./pages/CourseLessonEditPage').then((m) => ({ default: m.CourseLessonEditPage })))
const CourseLessonPage = lazy(() => import('./pages/CourseLessonPage').then((m) => ({ default: m.CourseLessonPage })))
const CoursePage = lazy(() => import('./pages/CoursePage').then((m) => ({ default: m.CoursePage })))
const CoursesPage = lazy(() => import('./pages/CoursesPage').then((m) => ({ default: m.CoursesPage })))
const ChallengePage = lazy(() => import('./pages/ChallengePage').then((m) => ({ default: m.ChallengePage })))
const DesignCasePage = lazy(() => import('./pages/DesignCasePage').then((m) => ({ default: m.DesignCasePage })))
const DesignListPage = lazy(() => import('./pages/DesignListPage').then((m) => ({ default: m.DesignListPage })))
const EntryPage = lazy(() => import('./pages/EntryPage').then((m) => ({ default: m.EntryPage })))
const LessonsPage = lazy(() => import('./pages/LessonsPage').then((m) => ({ default: m.LessonsPage })))
const StudentsOverviewPage = lazy(() => import('./pages/StudentsOverviewPage').then((m) => ({ default: m.StudentsOverviewPage })))
const SubmissionHistoryPage = lazy(() => import('./pages/SubmissionHistoryPage').then((m) => ({ default: m.SubmissionHistoryPage })))
const SubmissionPage = lazy(() => import('./pages/SubmissionPage').then((m) => ({ default: m.SubmissionPage })))

function Moved({ to }: { to: (params: Readonly<Params>) => string }) {
  const params = useParams()
  const { search } = useLocation()
  return <Navigate to={to(params) + search} replace />
}

// Whoever isn't signed in starts at the shop window.
function Start() {
  const { isAuthenticated } = useAuth()
  return isAuthenticated ? <HomePage /> : <Navigate to="/cursos" replace />
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={BASE}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Start />} />
            <Route path="/desafios" element={<RequireAuth><ChallengeList /></RequireAuth>} />
            <Route path="/desafios/novo" element={<RequireTeacher><ChallengeEditPage /></RequireTeacher>} />
            <Route path="/desafios/:id/editar" element={<RequireTeacher><ChallengeEditPage /></RequireTeacher>} />
            <Route path="/design" element={<RequireAuth><DesignListPage /></RequireAuth>} />
            <Route path="/design/:slug" element={<RequireAuth><DesignCasePage /></RequireAuth>} />
            <Route path="/entrar" element={<EntryPage />} />
            <Route path="/cursos" element={<CoursesPage />} />
            <Route path="/cursos/novo" element={<RequireTeacher><CourseEditPage /></RequireTeacher>} />
            <Route path="/cursos/:slug" element={<CoursePage />} />
            <Route path="/cursos/:slug/editar" element={<RequireTeacher><CourseEditPage /></RequireTeacher>} />
            <Route path="/cursos/:slug/aulas/nova" element={<RequireTeacher><CourseLessonEditPage /></RequireTeacher>} />
            <Route path="/cursos/:slug/aulas/:id" element={<RequireAuth><CourseLessonPage /></RequireAuth>} />
            <Route path="/cursos/:slug/aulas/:id/editar" element={<RequireTeacher><CourseLessonEditPage /></RequireTeacher>} />
            <Route path="/turmas" element={<RequireTeacher><ClassesPage /></RequireTeacher>} />
            <Route path="/aulas" element={<RequireAuth><LessonsPage /></RequireAuth>} />
            <Route path="/progresso" element={<RequireTeacher><StudentsOverviewPage /></RequireTeacher>} />
            <Route path="/historico" element={<RequireAuth><SubmissionHistoryPage /></RequireAuth>} />
            <Route path="/desafios/:id" element={<RequireAuth><ChallengePage /></RequireAuth>} />
            <Route path="/desafios/:id/envios/:subId" element={<RequireAuth><SubmissionPage /></RequireAuth>} />
            {/* Addresses from before, still in people's bookmarks and messages. */}
            <Route path="/submissions" element={<Moved to={() => '/historico'} />} />
            <Route path="/challenges/:id" element={<Moved to={(p) => `/desafios/${p.id}`} />} />
            <Route path="/challenges/:id/submissions/:subId" element={<Moved to={(p) => `/desafios/${p.id}/envios/${p.subId}`} />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App

import { lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'

import { AuthProvider } from './auth/AuthContext'
import { RequireAuth, RequireTeacher } from './auth/RequireAuth'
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
const LessonsPage = lazy(() => import('./pages/LessonsPage').then((m) => ({ default: m.LessonsPage })))
const StudentsOverviewPage = lazy(() => import('./pages/StudentsOverviewPage').then((m) => ({ default: m.StudentsOverviewPage })))
const SubmissionHistoryPage = lazy(() => import('./pages/SubmissionHistoryPage').then((m) => ({ default: m.SubmissionHistoryPage })))
const SubmissionPage = lazy(() => import('./pages/SubmissionPage').then((m) => ({ default: m.SubmissionPage })))

function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={BASE}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/desafios" element={<ChallengeList />} />
            <Route path="/desafios/novo" element={<RequireTeacher><ChallengeEditPage /></RequireTeacher>} />
            <Route path="/desafios/:id/editar" element={<RequireTeacher><ChallengeEditPage /></RequireTeacher>} />
            <Route path="/design" element={<RequireAuth><DesignListPage /></RequireAuth>} />
            <Route path="/design/:slug" element={<RequireAuth><DesignCasePage /></RequireAuth>} />
            <Route path="/cursos" element={<RequireAuth><CoursesPage /></RequireAuth>} />
            <Route path="/cursos/novo" element={<RequireTeacher><CourseEditPage /></RequireTeacher>} />
            <Route path="/cursos/:slug" element={<RequireAuth><CoursePage /></RequireAuth>} />
            <Route path="/cursos/:slug/editar" element={<RequireTeacher><CourseEditPage /></RequireTeacher>} />
            <Route path="/cursos/:slug/aulas/nova" element={<RequireTeacher><CourseLessonEditPage /></RequireTeacher>} />
            <Route path="/cursos/:slug/aulas/:id" element={<RequireAuth><CourseLessonPage /></RequireAuth>} />
            <Route path="/cursos/:slug/aulas/:id/editar" element={<RequireTeacher><CourseLessonEditPage /></RequireTeacher>} />
            <Route path="/turmas" element={<RequireTeacher><ClassesPage /></RequireTeacher>} />
            <Route path="/aulas" element={<RequireAuth><LessonsPage /></RequireAuth>} />
            <Route path="/progresso" element={<RequireTeacher><StudentsOverviewPage /></RequireTeacher>} />
            <Route path="/submissions" element={<RequireAuth><SubmissionHistoryPage /></RequireAuth>} />
            <Route path="/challenges/:id" element={<RequireAuth><ChallengePage /></RequireAuth>} />
            <Route path="/challenges/:id/submissions/:subId" element={<RequireAuth><SubmissionPage /></RequireAuth>} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App

import { BrowserRouter, Route, Routes } from 'react-router-dom'

import { AuthProvider } from './auth/AuthContext'
import { RequireAuth, RequireTeacher } from './auth/RequireAuth'
import { BASE } from './lib/base'
import { AppLayout } from './components/AppLayout'
import { ClassesPage } from './pages/ClassesPage'
import { CourseEditPage } from './pages/CourseEditPage'
import { CourseLessonEditPage } from './pages/CourseLessonEditPage'
import { CourseLessonPage } from './pages/CourseLessonPage'
import { CoursePage } from './pages/CoursePage'
import { CoursesPage } from './pages/CoursesPage'
import { ChallengeList } from './pages/ChallengeList'
import { ChallengePage } from './pages/ChallengePage'
import { DesignCasePage } from './pages/DesignCasePage'
import { DesignListPage } from './pages/DesignListPage'
import { LessonsPage } from './pages/LessonsPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { StudentsOverviewPage } from './pages/StudentsOverviewPage'
import { SubmissionHistoryPage } from './pages/SubmissionHistoryPage'
import { SubmissionPage } from './pages/SubmissionPage'

function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={BASE}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<ChallengeList />} />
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

import { BrowserRouter, Route, Routes } from 'react-router-dom'

import { AuthProvider } from './auth/AuthContext'
import { RequireAuth, RequireTeacher } from './auth/RequireAuth'
import { AppLayout } from './components/AppLayout'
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
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<ChallengeList />} />
            <Route path="/design" element={<RequireAuth><DesignListPage /></RequireAuth>} />
            <Route path="/design/:slug" element={<RequireAuth><DesignCasePage /></RequireAuth>} />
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

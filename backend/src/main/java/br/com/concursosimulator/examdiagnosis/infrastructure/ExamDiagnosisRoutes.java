package br.com.concursosimulator.examdiagnosis.infrastructure;

import static br.com.concursosimulator.shared.infrastructure.http.ApiRoute.Access.*;

import br.com.concursosimulator.shared.infrastructure.http.ApiArea;
import br.com.concursosimulator.shared.infrastructure.http.ApiArea.Cors;
import br.com.concursosimulator.shared.infrastructure.http.ApiRoute;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Rotas privadas das provas realizadas, das questões de provas, do caderno, do diagnóstico consolidado e do plano
 * (exam-diagnosis, D2/D9): somente conta ({@code ACCOUNT_PRINCIPAL}) na cadeia com sessão e CSRF. A posse continua na
 * aplicação; outro dono recebe 404 no adaptador web.
 */
@Configuration
public class ExamDiagnosisRoutes {
    public static final String AREA = "examdiagnosis.private";
    public static final String TAKEN_EXAMS = "/api/v1/me/taken-exams";
    public static final String EXAM_QUESTIONS = "/api/v1/me/exam-questions";
    public static final String EXAM_DIAGNOSIS = "/api/v1/me/exam-diagnosis";
    public static final String EXAM_STUDY_PLAN = "/api/v1/me/exam-study-plan";

    @Bean
    ApiArea examDiagnosisArea() {
        var paths = List.of(
                TAKEN_EXAMS,
                TAKEN_EXAMS + "/*",
                EXAM_QUESTIONS,
                EXAM_QUESTIONS + "/*",
                EXAM_QUESTIONS + "/*/retries",
                EXAM_QUESTIONS + "/*/images/*",
                EXAM_DIAGNOSIS,
                EXAM_STUDY_PLAN);
        return new ApiArea(
                AREA,
                ApiArea.Chain.SESSION,
                paths,
                Cors.credentialed("GET", "POST", "DELETE"),
                paths,
                true,
                List.of(
                        ApiRoute.post(TAKEN_EXAMS, ACCOUNT_PRINCIPAL),
                        ApiRoute.get(TAKEN_EXAMS, ACCOUNT_PRINCIPAL),
                        ApiRoute.get(TAKEN_EXAMS + "/{id}", ACCOUNT_PRINCIPAL),
                        ApiRoute.delete(TAKEN_EXAMS + "/{id}", ACCOUNT_PRINCIPAL),
                        ApiRoute.get(EXAM_QUESTIONS, ACCOUNT_PRINCIPAL),
                        ApiRoute.get(EXAM_QUESTIONS + "/{questionId}", ACCOUNT_PRINCIPAL),
                        ApiRoute.get(EXAM_QUESTIONS + "/{questionId}/images/{sha256}", ACCOUNT_PRINCIPAL),
                        ApiRoute.post(EXAM_QUESTIONS + "/{questionId}/retries", ACCOUNT_PRINCIPAL),
                        ApiRoute.get(EXAM_DIAGNOSIS, ACCOUNT_PRINCIPAL),
                        ApiRoute.get(EXAM_STUDY_PLAN, ACCOUNT_PRINCIPAL)));
    }
}

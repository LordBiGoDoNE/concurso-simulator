package br.com.concursosimulator.examdiagnosis.infrastructure;

import static br.com.concursosimulator.shared.infrastructure.http.ApiRoute.Access.*;

import br.com.concursosimulator.shared.infrastructure.http.ApiArea;
import br.com.concursosimulator.shared.infrastructure.http.ApiArea.Cors;
import br.com.concursosimulator.shared.infrastructure.http.ApiRoute;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Rotas privadas das provas realizadas (exam-diagnosis, D2/D9): somente conta ({@code ACCOUNT_PRINCIPAL}) na cadeia
 * com sessão e CSRF. A posse da prova continua na aplicação; outro dono recebe 404 no adaptador web.
 */
@Configuration
public class ExamDiagnosisRoutes {
    public static final String AREA = "examdiagnosis.private";
    public static final String TAKEN_EXAMS = "/api/v1/me/taken-exams";

    @Bean
    ApiArea examDiagnosisArea() {
        var paths = List.of(TAKEN_EXAMS, TAKEN_EXAMS + "/*");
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
                        ApiRoute.delete(TAKEN_EXAMS + "/{id}", ACCOUNT_PRINCIPAL)));
    }
}

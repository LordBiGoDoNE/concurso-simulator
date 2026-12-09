package br.com.concursosimulator.examdiagnosis.infrastructure;

import org.springframework.boot.security.autoconfigure.web.servlet.SecurityFilterProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Registra os limites da importação como filtro de servlet depois do {@code springSecurityFilterChain}: a cadeia
 * {@code SESSION} é compartilhada e composta pela plataforma, e este módulo não a edita. Assim 401/403 sempre vêm
 * antes de 413/415/429.
 */
@Configuration
public class TakenExamImportLimitsConfiguration {
    /** Importações simultâneas por instância (D9). */
    public static final int CONCURRENT_IMPORTS = 2;

    @Bean
    FilterRegistrationBean<TakenExamImportLimits> takenExamImportLimits() {
        var registration = new FilterRegistrationBean<>(
                new TakenExamImportLimits(ExamDiagnosisRoutes.TAKEN_EXAMS, CONCURRENT_IMPORTS));
        registration.addUrlPatterns(ExamDiagnosisRoutes.TAKEN_EXAMS);
        registration.setOrder(SecurityFilterProperties.DEFAULT_FILTER_ORDER + 10);
        return registration;
    }
}

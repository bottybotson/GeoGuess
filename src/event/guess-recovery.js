export default {
    data() {
        return { guessWasDisconnected: false, guessReconnectPending: false };
    },
    watch: {
        timingConnected(connected) {
            if (!connected) {
                this.guessWasDisconnected = this.guessScopeCurrent && this.phase === 'guessing';
                return;
            }
            if (!this.guessWasDisconnected) return;
            this.guessWasDisconnected = false;
            if (!this.guessScopeCurrent || this.phase !== 'guessing' || this.submittedGuess) return;
            if (this.loading || this.submissionAttempt || this.submissionState === 'error') {
                this.guessReconnectPending = true;
                this.reconcileGuessOnReconnect();
            }
        },
        loading() { this.reconcileGuessOnReconnect(); },
        submissionAttempt() { this.reconcileGuessOnReconnect(); },
    },
    methods: {
        resetGuessRecovery() {
            this.guessWasDisconnected = false;
            this.guessReconnectPending = false;
        },
        reconcileGuessOnReconnect() {
            if (!this.guessReconnectPending || this.loading || this.submissionAttempt || !this.timingConnected) return;
            this.guessReconnectPending = false;
            if (!this.gone && this.guessScopeCurrent && this.phase === 'guessing' && this.submissionState === 'error') {
                this.refresh();
            }
        },
    },
};
